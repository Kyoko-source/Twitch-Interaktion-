// Talks to Streamlabs Desktop on this PC through its named pipe "slobs" (on by default, no password).
// The page may only look at the scenes and switch between them, nothing else.
using System;
using System.Collections;
using System.Collections.Generic;
using System.IO;
using System.IO.Pipes;
using System.Text;
using System.Threading.Tasks;
using System.Web.Script.Serialization;

static class Streamlabs
{
    const int Patience = 4000;   // milliseconds for one answer
    static readonly object one = new object();

    /// <summary>Answers a message of the page: {"deck":"look","list":true} or {"deck":"switch","id":"scene_..."}.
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
            if (what != "look" && what != "switch") return null;
            lock (one)
                using (NamedPipeClientStream pipe = new NamedPipeClientStream(".", "slobs", PipeDirection.InOut, PipeOptions.Asynchronous))
                {
                    pipe.Connect(300);
                    if (what == "switch") Call(pipe, json, "makeSceneActive", Text(ask, "id"));
                    answer["active"] = Call(pipe, json, "activeSceneId");
                    if (ask.ContainsKey("list") && true.Equals(ask["list"])) answer["scenes"] = Scenes(Call(pipe, json, "getScenes"));
                }
        }
        catch (TimeoutException) { answer["problem"] = "closed"; }
        catch (UnauthorizedAccessException) { answer["problem"] = "admin"; }   // Streamlabs runs as administrator, we do not
        catch (Exception) { answer["problem"] = "busy"; }
        return json.Serialize(answer);
    }

    static List<object> Scenes(object found)
    {
        List<object> scenes = new List<object>();
        IEnumerable all = found as object[];
        if (all == null) throw new IOException("no scenes");
        foreach (object item in all)
        {
            Dictionary<string, object> scene = item as Dictionary<string, object>, small = new Dictionary<string, object>();
            small["id"] = Text(scene, "id");
            small["name"] = Text(scene, "name");
            scenes.Add(small);
        }
        return scenes;
    }

    static string Text(Dictionary<string, object> from, string key)
    {
        object value;
        return from != null && from.TryGetValue(key, out value) ? value as string ?? "" : "";
    }

    /// <summary>One question, one line as answer (JSON-RPC 2.0).</summary>
    static object Call(Stream pipe, JavaScriptSerializer json, string method, params object[] args)
    {
        Dictionary<string, object> parameters = new Dictionary<string, object>(), ask = new Dictionary<string, object>();
        parameters["resource"] = "ScenesService"; parameters["args"] = args;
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
        if (answer == null || answer.ContainsKey("error")) throw new IOException("refused");
        return answer.TryGetValue("result", out result) ? result : null;
    }
}
