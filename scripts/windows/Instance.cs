using System;
using System.IO;
using System.Net;
using System.Net.Sockets;
using System.Text.RegularExpressions;
using System.Web.Script.Serialization;
using System.Collections.Generic;

// The development server does not use the Windows installer mutex.
static class Instance {
    internal const string Address = "http://127.0.0.1:3100/";
    internal enum Kind { Free, Desktop, Source, Unknown }

    static string Read(string path) {
        var request = WebRequest.CreateHttp(Address + path);
        request.AllowAutoRedirect = false;
        request.Proxy = null;
        request.Timeout = request.ReadWriteTimeout = 4000;
        try {
            using (var response = request.GetResponse())
            using (var reader = new StreamReader(response.GetResponseStream())) {
                char[] buffer = new char[2048];
                int length = reader.ReadBlock(buffer,0,buffer.Length);
                return length == buffer.Length ? "" : new string(buffer,0,length).Trim();
            }
        } catch (WebException e) {
            if (e.Response != null) e.Response.Close();
            return "";
        } catch (IOException) { return ""; }
    }

    static bool Matches(string body, string service, string key, string expected) {
        try {
            var fields = new JavaScriptSerializer().Deserialize<Dictionary<string,object>>(body);
            return fields != null && fields.ContainsKey("service") && fields.ContainsKey(key)
                && service.Equals(fields["service"]) && expected.Equals(fields[key]);
        } catch (ArgumentException) { return false; }
          catch (InvalidOperationException) { return false; }
    }

    internal static Kind Identify(Func<string,string> read) {
        if (!Matches(read("api/health/ready"),"mapink-api","status","ready")) return Kind.Unknown;
        if (Regex.IsMatch(read("api/edition"),"^[a-f0-9]{16}$")) return Kind.Desktop;
        string web = read("api/identity");
        if (Matches(web,"mapink-web","milestone","board-1") &&
            Matches(web,"mapink-web","editor","B6")) return Kind.Source;
        return Kind.Unknown;
    }

    internal static Kind Detect() {
        var port = new TcpListener(IPAddress.Loopback,3100);
        try {
            port.ExclusiveAddressUse = true;
            port.Start();
            return Kind.Free;
        } catch (SocketException) {
            return Identify(Read);
        } finally { port.Stop(); }
    }
}
