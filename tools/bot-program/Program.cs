// "Fyokos Handlanger": the window for the Twitch bot's control page (frontend/public/bot).
// The page comes fresh from the server, so this program rarely needs an update.
// Built with the C# 5 compiler that ships with Windows: see build.ps1.
using System;
using System.Diagnostics;
using System.Drawing;
using System.IO;
using System.Reflection;
using System.Runtime.CompilerServices;
using System.Runtime.InteropServices;
using System.Threading;
using System.Threading.Tasks;
using System.Windows.Forms;
using Microsoft.Web.WebView2.Core;
using Microsoft.Web.WebView2.WinForms;

[assembly: AssemblyTitle("Fyokos Handlanger")]
[assembly: AssemblyProduct("Fyokos Handlanger")]
[assembly: AssemblyDescription("Steuerung für den Twitch-Bot")]
[assembly: AssemblyVersion("1.5.0.0")]

static class Program
{
    const string AppName = "Fyokos Handlanger";
    static readonly string Folder = Path.Combine(
        Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData), "FyokosHandlanger");

    [DllImport("user32.dll")] static extern bool SetProcessDPIAware();
    [DllImport("user32.dll")] static extern bool SetForegroundWindow(IntPtr window);
    [DllImport("user32.dll")] static extern bool ShowWindow(IntPtr window, int command);
    [DllImport("user32.dll", CharSet = CharSet.Unicode)] static extern IntPtr FindWindow(string cls, string title);

    [STAThread]
    static void Main()
    {
        bool first;
        using (new Mutex(true, "FyokosHandlanger", out first))
        {
            if (!first)
            {
                IntPtr open = FindWindow(null, AppName);
                if (open != IntPtr.Zero) { ShowWindow(open, 9); SetForegroundWindow(open); }
                return;
            }
            SetProcessDPIAware();
            Application.EnableVisualStyles();
            AppDomain.CurrentDomain.AssemblyResolve += FromInside;
            Run();
        }
    }

    // The two WebView2 libraries travel inside the .exe, so there is just one file to download.
    static Assembly FromInside(object sender, ResolveEventArgs e)
    {
        using (Stream s = Assembly.GetExecutingAssembly().GetManifestResourceStream(new AssemblyName(e.Name).Name + ".dll"))
        {
            if (s == null) return null;
            byte[] data = new byte[s.Length];
            int at = 0, n;
            while (at < data.Length && (n = s.Read(data, at, data.Length - at)) > 0) at += n;
            return Assembly.Load(data);
        }
    }

    [MethodImpl(MethodImplOptions.NoInlining)]
    static void Run()
    {
        Directory.CreateDirectory(Folder);
        string loader = Path.Combine(Folder, "WebView2Loader.dll");
        using (Stream s = Assembly.GetExecutingAssembly().GetManifestResourceStream("WebView2Loader.dll"))
        {
            if (!File.Exists(loader) || new FileInfo(loader).Length != s.Length)
                using (FileStream f = File.Create(loader)) s.CopyTo(f);
        }
        CoreWebView2Environment.SetLoaderDllFolderPath(Folder);
        Application.Run(new BotWindow(AppName, Path.Combine(Folder, "Daten")));
    }
}

class BotWindow : Form
{
    const string Host = "my-aviary.de";
    const string Home = "https://" + Host + "/bot/";
    readonly WebView2 view = new WebView2();
    readonly string data;

    public BotWindow(string title, string data)
    {
        this.data = data;
        float scale = DeviceDpi / 96f;
        Text = title;
        Icon = Icon.ExtractAssociatedIcon(Application.ExecutablePath);
        BackColor = Color.FromArgb(0x14, 0x11, 0x1f);
        StartPosition = FormStartPosition.CenterScreen;
        Rectangle screen = Screen.PrimaryScreen.WorkingArea;
        ClientSize = new Size(Math.Min((int)(1100 * scale), screen.Width - 60), Math.Min((int)(780 * scale), screen.Height - 80));
        MinimumSize = new Size((int)(420 * scale), (int)(480 * scale));
        view.Dock = DockStyle.Fill;
        view.DefaultBackgroundColor = BackColor;
        Controls.Add(view);
        Load += Start;
    }

    async void Start(object sender, EventArgs e)
    {
        try
        {
            CoreWebView2Environment env = await CoreWebView2Environment.CreateAsync(null, data, null);
            await view.EnsureCoreWebView2Async(env);
        }
        catch (WebView2RuntimeNotFoundException)
        {
            if (MessageBox.Show(this, "Windows fehlt noch ein kleiner Baustein von Microsoft (WebView2).\n\nDownload-Seite jetzt öffnen?",
                Text, MessageBoxButtons.YesNo, MessageBoxIcon.Information) == DialogResult.Yes)
                Open("https://developer.microsoft.com/microsoft-edge/webview2/consumer/");
            Close();
            return;
        }
        catch (Exception error)
        {
            MessageBox.Show(this, "Das Programm konnte nicht starten:\n\n" + error.Message, Text, MessageBoxButtons.OK, MessageBoxIcon.Error);
            Close();
            return;
        }
        CoreWebView2 web = view.CoreWebView2;
        web.Settings.AreDefaultContextMenusEnabled = false;
        web.Settings.AreDevToolsEnabled = false;
        web.Settings.IsStatusBarEnabled = false;
        web.Settings.IsPasswordAutosaveEnabled = false;
        web.Settings.IsGeneralAutofillEnabled = false;
        // This window only ever shows the control page; Twitch opens in the normal browser.
        web.NavigationStarting += delegate(object s, CoreWebView2NavigationStartingEventArgs a)
        {
            if (!a.Uri.StartsWith(Home, StringComparison.Ordinal)) a.Cancel = true;
        };
        web.NewWindowRequested += delegate(object s, CoreWebView2NewWindowRequestedEventArgs a)
        {
            a.Handled = true;
            Uri target;
            if (Uri.TryCreate(a.Uri, UriKind.Absolute, out target) && target.Scheme == "https" && target.Host == "www.twitch.tv") Open(target.AbsoluteUri);
        };
        web.NavigationCompleted += delegate(object s, CoreWebView2NavigationCompletedEventArgs a)
        {
            if (!a.IsSuccess && a.WebErrorStatus != CoreWebView2WebErrorStatus.OperationCanceled) Offline();
        };
        // The page "Streamdeck": scenes and volumes of Streamlabs on this PC and the user's own buttons.
        DeckButtons buttons = new DeckButtons(this, Path.GetDirectoryName(data));
        // Mutes everything else in Streamlabs while an advert is on stream.
        Giant giant = new Giant(Path.GetDirectoryName(data));   // the huge facecam
        AdMute mute = new AdMute("https://" + Host + "/api/stream-control/ad", Path.GetDirectoryName(data), giant);
        FormClosed += delegate { mute.Dispose(); giant.Dispose(); };
        await web.AddScriptToExecuteOnDocumentCreatedAsync("window.streamdeck = 5;");
        web.WebMessageReceived += async delegate(object s, CoreWebView2WebMessageReceivedEventArgs a)
        {
            if (!a.Source.StartsWith(Home, StringComparison.Ordinal)) return;
            string ask = a.WebMessageAsJson;
            string answer = await Task.Run(delegate { return Streamlabs.Answer(ask) ?? mute.Answer(ask) ?? giant.Answer(ask); });
            if (IsDisposed) return;
            if (answer == null) answer = buttons.Answer(ask);   // back on the window's thread, it may open dialogs
            if (answer != null && !IsDisposed) web.PostWebMessageAsJson(answer);
        };
        web.Navigate(Home);
    }

    void Offline()
    {
        if (MessageBox.Show(this, "Keine Verbindung zum Server. Ist das Internet an?", Text, MessageBoxButtons.RetryCancel, MessageBoxIcon.Warning) == DialogResult.Retry)
            view.CoreWebView2.Navigate(Home);
        else Close();
    }

    static void Open(string url)
    {
        try { Process.Start(new ProcessStartInfo(url) { UseShellExecute = true }); } catch (Exception) { /* no browser: nothing to do */ }
    }
}
