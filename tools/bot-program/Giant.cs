// "Riesen Marelle": the facecam fills the whole picture for a moment, turns around twice and goes back to its place.
// The button is in the page (Extras); the server passes it on and AdMute.cs, which asks there every second, calls Go().
// Only through placeAfter/setParent/setTransform of Streamlabs: its setNodesOrder breaks the scene when called from outside.
using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.IO;
using System.IO.Pipes;
using System.Text.RegularExpressions;
using System.Threading;
using System.Web.Script.Serialization;

class Giant : IDisposable
{
    const double Grown = 0.6, Turn = 0.9, Turned = 3.9, Shrink = 4.3, End = 4.9;   // seconds
    readonly JavaScriptSerializer json = new JavaScriptSerializer { MaxJsonLength = int.MaxValue, RecursionLimit = 1000 };
    readonly AutoResetEvent go = new AutoResetEvent(false);
    readonly ManualResetEvent stop = new ManualResetEvent(false);
    readonly string file, choice;   // file: where the camera belongs, so that it goes back even after a crash
    readonly Thread thread;
    string last = "";
    int refused;

    public Giant(string folder)
    {
        file = Path.Combine(folder, "riesig.json");
        choice = Path.Combine(folder, "facecam.txt");
        thread = new Thread(Work);
        thread.IsBackground = true;
        thread.Start();
    }

    /// <summary>The server says that somebody pressed the button; the same press arrives several times.</summary>
    public void Go(string id)
    {
        if (string.IsNullOrEmpty(id) || id == last) return;
        last = id;
        go.Set();
    }

    public void Dispose()
    {
        stop.Set();
        thread.Join(10000);
    }

    void Work()
    {
        WaitHandle[] wait = { stop, go };
        while (true)
        {
            int what = WaitHandle.WaitAny(wait, 1000);
            if (what == 0) break;
            try
            {
                if (!Streamlabs.Open()) continue;
                if (File.Exists(file)) Restore();
                if (what == 1 && !File.Exists(file)) Show();
            }
            catch (Exception) { /* Streamlabs busy or closing: the camera is put back in a second */ }
        }
        try { if (File.Exists(file)) Restore(); }
        catch (Exception) { /* the next start puts it back */ }
    }

    class Spot
    {
        public string Id, Scene, Resource, Source, Display, Parent, After;
        public Dictionary<string, object> Transform;
        public double Width, Height, X, Y, ScaleX, ScaleY, Rotation, MiddleX, MiddleY, Big, ScreenX, ScreenY;
    }

    object Ask(NamedPipeClientStream pipe, string resource, string method, params object[] args)
    {
        lock (Streamlabs.One) return Streamlabs.Call(pipe, json, resource, method, args);   // short, so that the Streamdeck keeps working meanwhile
    }

    static Dictionary<string, object> Part(Dictionary<string, object> from, string key)
    {
        object value;
        return from != null && from.TryGetValue(key, out value) ? value as Dictionary<string, object> : null;
    }

    static double Number(Dictionary<string, object> from, string key)
    {
        object value;
        return from != null && from.TryGetValue(key, out value) && value != null ? Convert.ToDouble(value) : 0;
    }

    Dictionary<string, Dictionary<string, object>> Sources(NamedPipeClientStream pipe)
    {
        Dictionary<string, Dictionary<string, object>> all = new Dictionary<string, Dictionary<string, object>>();
        foreach (Dictionary<string, object> source in Streamlabs.List(Ask(pipe, "SourcesService", "getSources"))) all[Streamlabs.Text(source, "sourceId")] = source;
        return all;
    }

    static bool IsCam(Dictionary<string, object> source) { return Streamlabs.Text(source, "type") == "dshow_input"; }

    /// <summary>Only the PC that streams has the overlay; the camera of a moderator at home stays as it is.</summary>
    bool HasOverlay(NamedPipeClientStream pipe, Dictionary<string, Dictionary<string, object>> sources)
    {
        foreach (string id in sources.Keys)
        {
            if (Streamlabs.Text(sources[id], "type") != "browser_source") continue;
            Dictionary<string, object> settings = Ask(pipe, "Source[" + json.Serialize(id) + "]", "getSettings") as Dictionary<string, object>;
            if (Streamlabs.Text(settings, "url").IndexOf(AdMute.Overlay, StringComparison.OrdinalIgnoreCase) >= 0) return true;
        }
        return false;
    }

    /// <summary>All visible cameras of a scene, also in the scenes inside it.</summary>
    void Look(NamedPipeClientStream pipe, string scene, Dictionary<string, Dictionary<string, object>> sources, HashSet<string> seen, List<Spot> spots)
    {
        if (scene == "" || !seen.Add(scene)) return;
        Dictionary<string, string> before = new Dictionary<string, string>();   // the last node so far in every folder
        foreach (Dictionary<string, object> node in Streamlabs.List(Ask(pipe, "Scene[" + json.Serialize(scene) + "]", "getNodes")))
        {
            string id = Streamlabs.Text(node, "id"), parent = Streamlabs.Text(node, "parentId"), after;
            before.TryGetValue(parent, out after);
            before[parent] = id;
            object visible;
            Dictionary<string, object> source;
            if (!sources.TryGetValue(Streamlabs.Text(node, "sourceId"), out source) || !node.TryGetValue("visible", out visible) || !true.Equals(visible)) continue;
            if (Streamlabs.Text(source, "type") == "scene") Look(pipe, Streamlabs.Text(node, "sourceId"), sources, seen, spots);
            if (!IsCam(source)) continue;
            Dictionary<string, object> transform = Part(node, "transform"), crop = Part(transform, "crop"), scale = Part(transform, "scale"), position = Part(transform, "position");
            Spot spot = new Spot();
            spot.Id = id; spot.Scene = scene; spot.Parent = parent; spot.After = after ?? "";
            spot.Resource = Streamlabs.Text(node, "resourceId"); spot.Source = Streamlabs.Text(node, "sourceId");
            spot.Display = Streamlabs.Text(node, "display") == "vertical" ? "vertical" : "horizontal";
            spot.Transform = transform;
            spot.Width = Number(source, "width") - Number(crop, "left") - Number(crop, "right");
            spot.Height = Number(source, "height") - Number(crop, "top") - Number(crop, "bottom");
            spot.X = Number(position, "x"); spot.Y = Number(position, "y");
            spot.ScaleX = Number(scale, "x"); spot.ScaleY = Number(scale, "y");
            spot.Rotation = Number(transform, "rotation");
            if (spot.Resource != "" && spot.Width > 0 && spot.Height > 0 && spot.ScaleX != 0 && spot.ScaleY != 0) spots.Add(spot);
        }
    }

    string Chosen()
    {
        try { return File.ReadAllText(choice).Trim(); } catch (IOException) { return ""; }
    }

    /// <summary>The facecam in the scene that is live: the chosen one, otherwise the one that sounds like a face.</summary>
    List<Spot> Find(NamedPipeClientStream pipe, Dictionary<string, Dictionary<string, object>> sources)
    {
        List<Spot> spots = new List<Spot>();
        Look(pipe, Ask(pipe, "ScenesService", "activeSceneId") as string ?? "", sources, new HashSet<string>(), spots);
        string cam = Chosen();
        if (cam == "" || !sources.ContainsKey(cam))
        {
            Spot best = spots.Find(delegate(Spot s) { return Regex.IsMatch(Streamlabs.Text(sources[s.Source], "name"), "face|gesicht|marell", RegexOptions.IgnoreCase); })
                ?? spots.Find(delegate(Spot s) { return Regex.IsMatch(Streamlabs.Text(sources[s.Source], "name"), "cam|kamera", RegexOptions.IgnoreCase); })
                ?? (spots.Count > 0 ? spots[0] : null);
            cam = best == null ? "" : best.Source;
        }
        spots = spots.FindAll(delegate(Spot s) { return s.Source == cam; });
        // Streamlabs keeps an upright twin of every item, which only counts with "Dual Output".
        if (spots.Exists(delegate(Spot s) { return s.Display == "vertical"; }) && spots.Exists(delegate(Spot s) { return s.Display == "horizontal"; }))
        {
            object dual = null;
            try { Dictionary<string, object> state = Ask(pipe, "DualOutputService", "state") as Dictionary<string, object>; if (state != null) state.TryGetValue("dualOutputMode", out dual); }
            catch (Streamlabs.Refused) { /* another version of Streamlabs: move both */ }
            if (false.Equals(dual)) spots = spots.FindAll(delegate(Spot s) { return s.Display == "horizontal"; });
        }
        return spots;
    }

    void Show()
    {
        using (NamedPipeClientStream pipe = Streamlabs.Connect())
        {
            Dictionary<string, Dictionary<string, object>> sources = Sources(pipe);
            if (!HasOverlay(pipe, sources)) return;
            List<Spot> spots = Find(pipe, sources);
            if (spots.Count == 0) return;
            Dictionary<string, object> screens = null;
            try { screens = Ask(pipe, "VideoSettingsService", "baseResolutions") as Dictionary<string, object>; }
            catch (Streamlabs.Refused) { /* another version of Streamlabs: the usual sizes */ }
            List<object> saved = new List<object>();
            foreach (Spot spot in spots)
            {
                Dictionary<string, object> screen = Part(screens, spot.Display), one = new Dictionary<string, object>();
                bool upright = spot.Display == "vertical";
                spot.ScreenX = Number(screen, "baseWidth"); spot.ScreenY = Number(screen, "baseHeight");
                if (spot.ScreenX <= 0 || spot.ScreenY <= 0) { spot.ScreenX = upright ? 720 : 1920; spot.ScreenY = upright ? 1280 : 1080; }
                spot.Big = Math.Max(spot.ScreenX / spot.Width, spot.ScreenY / spot.Height);
                double[] middle = Middle(spot.Width * spot.ScaleX, spot.Height * spot.ScaleY, spot.Rotation);
                spot.MiddleX = spot.X + middle[0]; spot.MiddleY = spot.Y + middle[1];
                one["resource"] = spot.Resource; one["parent"] = spot.Parent; one["after"] = spot.After; one["transform"] = spot.Transform;
                saved.Add(one);
            }
            Directory.CreateDirectory(Path.GetDirectoryName(file));
            File.WriteAllText(file, json.Serialize(saved));
            refused = 0;
            try
            {
                foreach (Spot spot in spots) Ask(pipe, spot.Resource, "placeAfter", "");   // after nothing: in front of everything
                Stopwatch clock = Stopwatch.StartNew();
                for (double at; (at = clock.Elapsed.TotalSeconds) < End && !stop.WaitOne(8);)
                    foreach (Spot spot in spots) Draw(pipe, spot, at);
            }
            catch (Streamlabs.Refused) { /* the camera was deleted meanwhile */ }
        }
        Restore();
    }

    static double Soft(double x) { x = Math.Max(0, Math.Min(1, x)); return x * x * (3 - 2 * x); }

    /// <summary>From the corner that Streamlabs turns around to the middle of the picture.</summary>
    static double[] Middle(double width, double height, double degrees)
    {
        double a = degrees * Math.PI / 180;
        return new double[] { (width * Math.Cos(a) - height * Math.Sin(a)) / 2, (width * Math.Sin(a) + height * Math.Cos(a)) / 2 };
    }

    void Draw(NamedPipeClientStream pipe, Spot s, double at)
    {
        double big = Math.Min(Soft(at / Grown), 1 - Soft((at - Shrink) / (End - Shrink)));
        double angle = s.Rotation * (1 - big) + 720 * Soft((at - Turn) / (Turned - Turn));
        double scaleX = s.ScaleX + (Math.Sign(s.ScaleX) * s.Big - s.ScaleX) * big, scaleY = s.ScaleY + (Math.Sign(s.ScaleY) * s.Big - s.ScaleY) * big;
        double[] middle = Middle(s.Width * scaleX, s.Height * scaleY, angle);
        Dictionary<string, object> transform = new Dictionary<string, object>();
        transform["position"] = Pair(s.MiddleX + (s.ScreenX / 2 - s.MiddleX) * big - middle[0], s.MiddleY + (s.ScreenY / 2 - s.MiddleY) * big - middle[1]);
        transform["scale"] = Pair(scaleX, scaleY);
        transform["rotation"] = angle % 360;
        Ask(pipe, s.Resource, "setTransform", transform);
    }

    static Dictionary<string, object> Pair(double x, double y)
    {
        Dictionary<string, object> pair = new Dictionary<string, object>();
        pair["x"] = x; pair["y"] = y;
        return pair;
    }

    /// <summary>Everything back to where it was, from front to back, so that every "after" is already in its place.</summary>
    void Restore()
    {
        object[] saved = null;
        try { saved = json.DeserializeObject(File.ReadAllText(file)) as object[]; } catch (ArgumentException) { /* broken file */ }
        bool all = true;
        if (saved != null)
            using (NamedPipeClientStream pipe = Streamlabs.Connect())
                foreach (object item in saved)
                {
                    Dictionary<string, object> one = item as Dictionary<string, object>;
                    string resource = Streamlabs.Text(one, "resource"), parent = Streamlabs.Text(one, "parent"), after = Streamlabs.Text(one, "after");
                    try
                    {
                        Ask(pipe, resource, "setTransform", one["transform"]);
                        if (after == "" && parent != "") Ask(pipe, resource, "setParent", parent);
                        else Ask(pipe, resource, "placeAfter", after);
                    }
                    catch (Streamlabs.Refused) { all = false; }
                }
        if (all || ++refused >= 10) File.Delete(file);   // Streamlabs may still be loading; after that the camera no longer exists
    }

    /// <summary>Answers {"deck":"cam"} or {"deck":"cam","choose":"dshow_input_..."}: which cameras are there, and would it work now?</summary>
    public string Answer(string message)
    {
        Dictionary<string, object> ask = json.DeserializeObject(message) as Dictionary<string, object>, answer = new Dictionary<string, object>();
        if (Streamlabs.Text(ask, "deck") != "cam") return null;
        answer["deck"] = true;
        try
        {
            if (ask.ContainsKey("choose")) File.WriteAllText(choice, Streamlabs.Text(ask, "choose"));
            using (NamedPipeClientStream pipe = Streamlabs.Connect())
            {
                Dictionary<string, Dictionary<string, object>> sources = Sources(pipe);
                List<object> cams = new List<object>();
                foreach (string id in sources.Keys)
                {
                    if (!IsCam(sources[id])) continue;
                    Dictionary<string, object> cam = new Dictionary<string, object>();
                    cam["id"] = id; cam["name"] = Streamlabs.Text(sources[id], "name");
                    cams.Add(cam);
                }
                answer["cams"] = cams;
                answer["chosen"] = sources.ContainsKey(Chosen()) ? Chosen() : "";
                answer["cam"] = !HasOverlay(pipe, sources) ? "overlay" : cams.Count == 0 ? "none" : Find(pipe, sources).Count == 0 ? "hidden" : "ready";
            }
        }
        catch (TimeoutException) { answer["cam"] = "closed"; }
        catch (UnauthorizedAccessException) { answer["cam"] = "admin"; }
        catch (Exception) { answer["cam"] = "busy"; }
        return json.Serialize(answer);
    }
}
