// Talks to Streamlabs Desktop on this PC through its named pipe "slobs" (on by default, no password).
// The page may look at the scenes and switch between them, look at the volumes and change them, nothing else. AdMute.cs and Giant.cs use the same way in.
using System;
using System.Collections.Generic;
using System.IO;
using System.IO.Pipes;
using System.Text;
using System.Threading.Tasks;
using System.Web.Script.Serialization;

static class Streamlabs
{
    const int Patience = 4000;   // milliseconds for one answer
    public static readonly object One = new object();   // one conversation at a time

    /// <summary>Answers a message of the page: {"deck":"look","list":true} or {"deck":"switch","id":"scene_..."},
    /// {"deck":"sounds"}, {"deck":"level","id":"...","level":80} or {"deck":"silence","id":"...","on":true}.
    /// Returns null if the message is not meant for the deck.</summary>
    public static string Answer(string message)
    {
        JavaScriptSerializer json = new JavaScriptSerializer { MaxJsonLength = int.MaxValue, RecursionLimit = 1000 };
        Dictionary<string, object> answer = new Dictionary<string, object>();
        answer["deck"] = true;
        try
        {
            Dictionary<string, object> ask = json.DeserializeObject(message) as Dictionary<string, object>;
            string what = Text(ask, "deck");
            if (what == "sounds" || what == "level" || what == "silence") return Volume(json, what, ask, answer);
            if (what != "look" && what != "switch") return null;
            lock (One)
                using (NamedPipeClientStream pipe = Connect())
                {
                    if (what == "switch") Call(pipe, json, "ScenesService", "makeSceneActive", Text(ask, "id"));
                    answer["active"] = Call(pipe, json, "ScenesService", "activeSceneId");
                    if (ask.ContainsKey("list") && true.Equals(ask["list"])) answer["scenes"] = Scenes(Call(pipe, json, "ScenesService", "getScenes"));
                }
        }
        catch (TimeoutException) { answer["problem"] = "closed"; }
        catch (UnauthorizedAccessException) { answer["problem"] = "admin"; }   // Streamlabs runs as administrator, we do not
        catch (Exception) { answer["problem"] = "busy"; }
        return json.Serialize(answer);
    }

    static string Volume(JavaScriptSerializer json, string what, Dictionary<string, object> ask, Dictionary<string, object> answer)
    {
        if (what == "level") answer["leveled"] = true;   // the page sends the next position after this, even if it went wrong
        try
        {
            lock (One)
                using (NamedPipeClientStream pipe = Connect())
                {
                    string source = "AudioSource[" + json.Serialize(Text(ask, "id")) + "]";
                    if (what == "level") Call(pipe, json, source, "setDeflection", Math.Max(0, Math.Min(100, Convert.ToDouble(ask["level"]))) / 100);
                    else
                    {
                        if (what == "silence") Call(pipe, json, source, "setMuted", true.Equals(ask["on"]));
                        answer["sounds"] = Sounds(Call(pipe, json, "AudioService", "getSources"));
                    }
                }
        }
        catch (Exception) { if (what != "level") return null; }   // closed or busy: "look" already tells the page
        return json.Serialize(answer);
    }

    static List<object> Sounds(object found)
    {
        List<object> sounds = new List<object>();
        foreach (Dictionary<string, object> source in List(found))
        {
            object fader, level, muted;
            if (Text(source, "sourceId") == "" || !source.TryGetValue("fader", out fader) || !(fader is Dictionary<string, object>)) continue;
            if (!((Dictionary<string, object>)fader).TryGetValue("deflection", out level) || level == null) continue;
            Dictionary<string, object> small = new Dictionary<string, object>();
            small["id"] = Text(source, "sourceId");
            small["name"] = Text(source, "name");
            small["level"] = (int)Math.Round(Math.Max(0, Math.Min(1, Convert.ToDouble(level))) * 100);
            small["muted"] = source.TryGetValue("muted", out muted) && true.Equals(muted);
            sounds.Add(small);
        }
        return sounds;
    }

    static List<object> Scenes(object found)
    {
        List<object> scenes = new List<object>();
        foreach (Dictionary<string, object> scene in List(found))
        {
            Dictionary<string, object> small = new Dictionary<string, object>();
            small["id"] = Text(scene, "id");
            small["name"] = Text(scene, "name");
            scenes.Add(small);
        }
        return scenes;
    }

    public class Refused : IOException { public Refused() : base("refused") { } }

    public static bool Open()
    {
        return Directory.GetFiles(@"\\.\pipe\", "slobs").Length > 0;
    }

    public static NamedPipeClientStream Connect()
    {
        NamedPipeClientStream pipe = new NamedPipeClientStream(".", "slobs", PipeDirection.InOut, PipeOptions.Asynchronous);
        try { pipe.Connect(300); } catch (Exception) { pipe.Dispose(); throw; }
        return pipe;
    }

    public static List<Dictionary<string, object>> List(object found)
    {
        object[] all = found as object[];
        if (all == null) throw new IOException("no list");
        List<Dictionary<string, object>> list = new List<Dictionary<string, object>>();
        foreach (object item in all) if (item is Dictionary<string, object>) list.Add((Dictionary<string, object>)item);
        return list;
    }

    public static string Text(Dictionary<string, object> from, string key)
    {
        object value;
        return from != null && from.TryGetValue(key, out value) ? value as string ?? "" : "";
    }

    /// <summary>One question, one line as answer (JSON-RPC 2.0).</summary>
    public static object Call(Stream pipe, JavaScriptSerializer json, string resource, string method, params object[] args)
    {
        Dictionary<string, object> parameters = new Dictionary<string, object>(), ask = new Dictionary<string, object>();
        parameters["resource"] = resource; parameters["args"] = args;
        ask["jsonrpc"] = "2.0"; ask["id"] = 1; ask["method"] = method; ask["params"] = parameters;
        byte[] line = Encoding.UTF8.GetBytes(json.Serialize(ask) + "\n");
        if (!pipe.WriteAsync(line, 0, line.Length).Wait(Patience)) throw new IOException("no answer");
        MemoryStream got = new MemoryStream();
        byte[] part = new byte[65536];
        DateTime end = DateTime.UtcNow.AddMilliseconds(Patience);
        while (true)
        {
            Task<int> read = pipe.ReadAsync(part, 0, part.Length);
            int left = (int)(end - DateTime.UtcNow).TotalMilliseconds;
            if (left <= 0 || !read.Wait(left) || read.Result == 0) throw new IOException("no answer");
            int stop = Array.IndexOf(part, (byte)'\n', 0, read.Result);
            got.Write(part, 0, stop < 0 ? read.Result : stop);
            if (stop >= 0) break;
        }
        Dictionary<string, object> answer = json.DeserializeObject(Encoding.UTF8.GetString(got.ToArray())) as Dictionary<string, object>;
        object result;
        if (answer == null || answer.ContainsKey("error")) throw new Refused();
        return answer.TryGetValue("result", out result) ? result : null;
    }
}
