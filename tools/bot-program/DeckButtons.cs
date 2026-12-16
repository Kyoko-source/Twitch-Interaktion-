// The user's own buttons on the page "Streamdeck": links, programs, files and folders.
// They stay on this PC. The page can only press a saved button; a new path needs the user's yes
// in a window of this program (choosing the file there counts as yes), so the website alone can never start anything.
using System;
using System.Collections.Generic;
using System.ComponentModel;
using System.Diagnostics;
using System.Drawing;
using System.Drawing.Imaging;
using System.IO;
using System.Text;
using System.Web.Script.Serialization;
using System.Windows.Forms;

class DeckButtons
{
    const int Most = 60;
    readonly Form window;
    readonly string file;
    readonly JavaScriptSerializer json = new JavaScriptSerializer();
    readonly List<Dictionary<string, string>> buttons = new List<Dictionary<string, string>>();
    readonly HashSet<string> chosen = new HashSet<string>(StringComparer.OrdinalIgnoreCase);

    public DeckButtons(Form window, string folder)
    {
        this.window = window;
        file = Path.Combine(folder, "streamdeck.json");
        try { if (File.Exists(file)) buttons = json.Deserialize<List<Dictionary<string, string>>>(File.ReadAllText(file, Encoding.UTF8)) ?? buttons; }
        catch (Exception) { try { File.Copy(file, file + ".kaputt", true); } catch (Exception) { /* then without a copy */ } }
    }

    /// <summary>Answers "buttons", "press", "save", "remove", "first", "file" and "folder"; null for everything else. Needs the window's thread.</summary>
    public string Answer(string message)
    {
        Dictionary<string, object> answer = new Dictionary<string, object>();
        answer["deck"] = true;
        try
        {
            Dictionary<string, object> ask = json.DeserializeObject(message) as Dictionary<string, object>;
            string id = Text(ask, "id");
            Dictionary<string, string> button = buttons.Find(delegate(Dictionary<string, string> b) { return b["id"] == id; });
            switch (Text(ask, "deck"))
            {
                case "buttons": break;
                case "press": if (button != null) Press(button["target"]); return json.Serialize(answer);
                case "file": answer["picked"] = PickFile(); return json.Serialize(answer);
                case "folder": answer["picked"] = PickFolder(); return json.Serialize(answer);
                case "save": answer["saved"] = Save(button, Text(ask, "name").Trim(), Text(ask, "target")); break;
                case "remove": buttons.Remove(button); Write(); answer["saved"] = true; break;
                case "first": if (button != null) { buttons.Remove(button); buttons.Insert(0, button); Write(); } answer["saved"] = true; break;
                default: return null;
            }
            answer["buttons"] = Shown();
        }
        catch (DeckProblem problem) { answer["error"] = problem.Message; }
        catch (Exception problem) { answer["error"] = "Das hat nicht geklappt: " + problem.Message; }
        return json.Serialize(answer);
    }

    /// <summary>Returns the id of the button, the page keeps its colour under it.</summary>
    string Save(Dictionary<string, string> button, string name, string target)
    {
        target = target.Trim().Trim('"').Trim();
        if (target == "") throw new DeckProblem("Trag einen Link oder einen Pfad ein.");
        if (name.Length > 40) name = name.Substring(0, 40);
        if (button == null && buttons.Count >= Most) throw new DeckProblem("Mehr als " + Most + " Knöpfe gehen nicht.");
        bool path = IsPath(target);
        if (path)
        {
            target = Environment.ExpandEnvironmentVariables(target);
            if (!Path.IsPathRooted(target) || !(File.Exists(target) || Directory.Exists(target))) throw new DeckProblem("Diesen Pfad gibt es auf dem PC nicht.");
            bool known = chosen.Contains(target) || (button != null && button["target"] == target);
            if (!known && MessageBox.Show(window, "Soll dieser Knopf auf deinem Streamdeck das hier öffnen dürfen?\n\n" + target, window.Text,
                MessageBoxButtons.YesNo, MessageBoxIcon.Question) != DialogResult.Yes) throw new DeckProblem("Nicht gespeichert.");
        }
        else target = Link(target);
        if (name == "") name = path ? NameOf(target) : new Uri(target).Host;
        if (button == null)
        {
            button = new Dictionary<string, string>();
            button["id"] = Guid.NewGuid().ToString("N");
            buttons.Add(button);
        }
        button["name"] = name; button["target"] = target;
        Write();
        return button["id"];
    }

    static bool IsPath(string target)
    {
        return target.StartsWith("\\\\") || target.StartsWith("%") || (target.Length > 2 && char.IsLetter(target[0]) && target[1] == ':' && (target[2] == '\\' || target[2] == '/'));
    }

    static string Link(string target)
    {
        Uri link;
        if (!target.Contains("://")) target = "https://" + target;
        if (!Uri.TryCreate(target, UriKind.Absolute, out link) || (link.Scheme != "https" && link.Scheme != "http") || !link.Host.Contains("."))
            throw new DeckProblem("Das ist kein Link und kein Pfad. Beispiele: twitch.tv oder C:\\Spiele\\Spiel.exe");
        return link.AbsoluteUri;
    }

    static string NameOf(string path)
    {
        if (Directory.Exists(path)) { string name = new DirectoryInfo(path).Name; return name == "" ? path : name; }
        return Path.GetFileNameWithoutExtension(path);
    }

    void Press(string target)
    {
        ProcessStartInfo start = new ProcessStartInfo(IsPath(target) ? target : Link(target)) { UseShellExecute = true };
        if (IsPath(target))
        {
            if (File.Exists(target)) start.WorkingDirectory = Path.GetDirectoryName(target);
            else if (!Directory.Exists(target)) throw new DeckProblem("Das gibt es nicht mehr: " + target);
        }
        try { Process.Start(start); }
        catch (Win32Exception error) { if (error.NativeErrorCode != 1223) throw; }   // 1223: the user said no to the administrator question
    }

    string PickFile()
    {
        // Shortcuts stay shortcuts: they know how to start a game correctly.
        using (OpenFileDialog dialog = new OpenFileDialog { Title = "Programm oder Datei für das Streamdeck", Filter = "Alles|*.*", DereferenceLinks = false,
            InitialDirectory = Environment.GetFolderPath(Environment.SpecialFolder.DesktopDirectory) })
            return dialog.ShowDialog(window) == DialogResult.OK ? Chosen(dialog.FileName) : "";
    }

    string PickFolder()
    {
        using (FolderBrowserDialog dialog = new FolderBrowserDialog { Description = "Ordner für das Streamdeck" })
            return dialog.ShowDialog(window) == DialogResult.OK ? Chosen(dialog.SelectedPath) : "";
    }

    string Chosen(string path) { chosen.Add(path); return path; }

    List<object> Shown()
    {
        List<object> all = new List<object>();
        foreach (Dictionary<string, string> b in buttons)
        {
            Dictionary<string, string> one = new Dictionary<string, string>(b);
            bool path = IsPath(b["target"]);
            one["kind"] = !path ? "link" : Directory.Exists(b["target"]) ? "folder" : "file";
            if (one["kind"] == "file") one["icon"] = Picture(b["target"]);
            all.Add(one);
        }
        return all;
    }

    static string Picture(string path)
    {
        try
        {
            using (Icon icon = Icon.ExtractAssociatedIcon(path))
            using (Bitmap picture = icon.ToBitmap())
            using (MemoryStream png = new MemoryStream())
            {
                picture.Save(png, ImageFormat.Png);
                return "data:image/png;base64," + Convert.ToBase64String(png.ToArray());
            }
        }
        catch (Exception) { return ""; }
    }

    void Write()
    {
        File.WriteAllText(file + ".neu", json.Serialize(buttons), new UTF8Encoding(false));
        if (File.Exists(file)) File.Replace(file + ".neu", file, null); else File.Move(file + ".neu", file);
    }

    static string Text(Dictionary<string, object> from, string key)
    {
        object value;
        return from != null && from.TryGetValue(key, out value) ? value as string ?? "" : "";
    }

    class DeckProblem : Exception { public DeckProblem(string text) : base(text) { } }
}
