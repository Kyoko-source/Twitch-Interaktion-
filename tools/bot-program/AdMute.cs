// While an advert is on stream, everything else in Streamlabs on this PC is muted: microphone, game, music,
// alerts. Only the overlay itself keeps its sound, because the advert plays there.
// Runs by itself as long as the program is open, whoever started the advert (program, chat or website).
using System;
using System.Collections.Generic;
using System.IO;
using System.IO.Pipes;
using System.Net;
using System.Text;
using System.Threading;
using System.Web.Script.Serialization;

class AdMute : IDisposable
{
    public const string Overlay = "/stream/control";
    readonly JavaScriptSerializer json = new JavaScriptSerializer { MaxJsonLength = int.MaxValue, RecursionLimit = 1000 };
    readonly ManualResetEvent stop = new ManualResetEvent(false);
    readonly string url, file;   // file: what we muted, so that it comes back even after a crash
    readonly Thread thread;
    readonly Giant giant;        // hears about its button here, so that only one of us asks the server
    string done = "";            // the advert that is already taken care of
    DateTime until = DateTime.MinValue;

    public AdMute(string url, string folder, Giant giant)
    {
        this.giant = giant;
        this.url = url;
        file = Path.Combine(folder, "stumm.json");
        try { ServicePointManager.SecurityProtocol |= SecurityProtocolType.Tls12; } catch (NotSupportedException) { }
        thread = new Thread(Work);
        thread.IsBackground = true;
        thread.Start();
    }

    /// <summary>The window closes: nobody may stay muted.</summary>
    public void Dispose()
    {
        stop.Set();
        thread.Join(10000);
    }

    void Work()
    {
        while (!stop.WaitOne(1000))
        {
            try { Step(); }
            catch (Exception) { /* Streamlabs busy or closing: again in a second */ }
        }
        try { if (File.Exists(file)) Restore(); }
        catch (Exception) { /* the next start brings the sound back */ }
    }

    void Step()
    {
        if (!Streamlabs.Open()) return;
        Dictionary<string, object> ad;
        if (Ask(out ad))
        {
            if (ad != null)
            {
                until = DateTime.UtcNow.AddSeconds(Math.Min(900, Convert.ToDouble(ad["left"])));
                string id = Convert.ToString(ad["id"]);
                if (id != done) { Mute(); done = id; }
                return;
            }
        }
        else if (DateTime.UtcNow < until) return;   // no connection: wait until the advert must be over
        done = "";
        if (File.Exists(file)) Restore();
    }

    /// <summary>False if the server cannot be reached; ad is null if none is running.</summary>
    bool Ask(out Dictionary<string, object> ad)
    {
        ad = null;
        try
        {
            HttpWebRequest ask = (HttpWebRequest)WebRequest.Create(url + giant.Query);
            ask.Timeout = ask.ReadWriteTimeout = 4000;
            using (WebResponse answer = ask.GetResponse())
            using (StreamReader text = new StreamReader(answer.GetResponseStream(), Encoding.UTF8))
            {
                Dictionary<string, object> all = json.DeserializeObject(text.ReadToEnd()) as Dictionary<string, object>;
                if (all == null || !all.ContainsKey("ad")) return false;
                ad = all["ad"] as Dictionary<string, object>;
                giant.Go(Streamlabs.Text(all, "giant"));
                object camera;
                giant.Camera(all.TryGetValue("camera", out camera) ? camera as Dictionary<string, object> : null);
                return true;
            }
        }
        catch (Exception) { return false; }
    }

    class Sound { public string Id, Resource, Type; public bool Muted, IsOverlay; }

    /// <summary>All sources with sound. direct: the sound of the overlay goes straight into Streamlabs, not over the speakers.</summary>
    List<Sound> Sounds(NamedPipeClientStream pipe, out bool direct)
    {
        direct = true;
        Dictionary<string, string> types = new Dictionary<string, string>();
        HashSet<string> overlays = new HashSet<string>();
        foreach (Dictionary<string, object> source in Streamlabs.List(Streamlabs.Call(pipe, json, "SourcesService", "getSources")))
        {
            string id = Streamlabs.Text(source, "sourceId"), type = Streamlabs.Text(source, "type");
            types[id] = type;
            if (type != "browser_source") continue;
            Dictionary<string, object> settings = Streamlabs.Call(pipe, json, Resource(source, "Source", id), "getSettings") as Dictionary<string, object>;
            if (Streamlabs.Text(settings, "url").IndexOf(Overlay, StringComparison.OrdinalIgnoreCase) < 0) continue;
            overlays.Add(id);
            object reroute;
            if (!settings.TryGetValue("reroute_audio", out reroute) || !true.Equals(reroute)) direct = false;
        }
        List<Sound> sounds = new List<Sound>();
        foreach (Dictionary<string, object> source in Streamlabs.List(Streamlabs.Call(pipe, json, "AudioService", "getSources")))
        {
            Sound sound = new Sound();
            sound.Id = Streamlabs.Text(source, "sourceId");
            if (sound.Id == "") continue;
            sound.Resource = Resource(source, "AudioSource", sound.Id);
            types.TryGetValue(sound.Id, out sound.Type);
            sound.Muted = source.ContainsKey("muted") && true.Equals(source["muted"]);
            sound.IsOverlay = overlays.Contains(sound.Id);
            sounds.Add(sound);
        }
        return sounds;
    }

    static string Resource(Dictionary<string, object> source, string kind, string id)
    {
        string given = Streamlabs.Text(source, "resourceId");
        return given != "" ? given : kind + "[\"" + id + "\"]";
    }

    void Mute()
    {
        lock (Streamlabs.One)
            using (NamedPipeClientStream pipe = Streamlabs.Connect())
            {
                bool direct;
                List<Sound> sounds = Sounds(pipe, out direct), loud = new List<Sound>();
                if (!sounds.Exists(delegate(Sound s) { return s.IsOverlay; })) return;   // the advert does not play in this Streamlabs
                Dictionary<string, object> mine = Saved();
                foreach (Sound sound in sounds)
                {
                    if (sound.IsOverlay || sound.Muted) continue;
                    if (!direct && sound.Type == "wasapi_output_capture") continue;   // would silence the advert as well
                    loud.Add(sound);
                    mine[sound.Id] = sound.Resource;
                }
                Directory.CreateDirectory(Path.GetDirectoryName(file));
                File.WriteAllText(file, json.Serialize(mine));
                foreach (Sound sound in loud) Switch(pipe, sound.Resource, true);
            }
    }

    void Restore()
    {
        lock (Streamlabs.One)
            using (NamedPipeClientStream pipe = Streamlabs.Connect())
                foreach (object resource in Saved().Values) Switch(pipe, resource as string, false);
        File.Delete(file);
    }

    void Switch(NamedPipeClientStream pipe, string resource, bool muted)
    {
        try { Streamlabs.Call(pipe, json, resource, "setMuted", muted); }
        catch (Streamlabs.Refused) { /* the source was deleted meanwhile */ }
    }

    Dictionary<string, object> Saved()
    {
        try { return json.DeserializeObject(File.ReadAllText(file)) as Dictionary<string, object> ?? new Dictionary<string, object>(); }
        catch (IOException) { return new Dictionary<string, object>(); }
        catch (ArgumentException) { return new Dictionary<string, object>(); }
    }

    /// <summary>Answers {"deck":"mute"}: would muting work right now? Null if the message is not meant for us.</summary>
    public string Answer(string message)
    {
        Dictionary<string, object> ask = json.DeserializeObject(message) as Dictionary<string, object>, answer = new Dictionary<string, object>();
        if (Streamlabs.Text(ask, "deck") != "mute") return null;
        answer["deck"] = true;
        try
        {
            lock (Streamlabs.One)
                using (NamedPipeClientStream pipe = Streamlabs.Connect())
                {
                    bool direct;
                    Sound overlay = Sounds(pipe, out direct).Find(delegate(Sound s) { return s.IsOverlay; });
                    answer["mute"] = overlay == null ? "overlay" : overlay.Muted ? "silent" : direct ? "ready" : "desktop";
                }
        }
        catch (TimeoutException) { answer["mute"] = "closed"; }
        catch (UnauthorizedAccessException) { answer["mute"] = "admin"; }
        catch (Exception) { answer["mute"] = "busy"; }
        return json.Serialize(answer);
    }
}
