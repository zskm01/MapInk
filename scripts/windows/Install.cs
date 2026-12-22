using System;
using System.IO;
using System.IO.Compression;
using System.Linq;
using System.Net;
using System.Reflection;
using System.Security.Cryptography;
using System.Text.RegularExpressions;
using System.Threading;

static class Install {
    internal const string Runtime = "$RUNTIME", Digest = "$SHA", Build = "$BUILD";
    internal static readonly string Self = Assembly.GetExecutingAssembly().Location;
#if PACKAGE_TEST
    internal static readonly string Home = Path.Combine(AppDomain.CurrentDomain.BaseDirectory, "临时 安装");
#else
    internal static readonly string Home = Path.Combine(Environment.GetFolderPath(
        Environment.SpecialFolder.LocalApplicationData), "MapInk");
#endif
    static string Record { get { return Path.Combine(Home, "install-location.txt"); } }
    internal static string Exe(string folder) { return Path.Combine(folder, "MapInk.exe"); }

    internal static string Normalize(string input) {
        string path = input.Trim().Replace('/', '\\');
        if (!Regex.IsMatch(path, @"^[a-zA-Z]:\\") || path.Substring(2).IndexOfAny(new[]{':','*','?','"','<','>','|'}) >= 0)
            throw new IOException(@"请选择本机文件夹，例如 D:\Apps\MapInk。");
        path = Path.GetFullPath(path).TrimEnd('\\');
        if (path.Length < 3 || File.Exists(path)) throw new IOException("请选择文件夹，不能直接使用盘符或已有文件。");
        if (path.Length > 125) throw new IOException("路径过长，请选择更短的目录以容纳运行组件。");
        if (new DriveInfo(Path.GetPathRoot(path)).DriveType == DriveType.Network)
            throw new IOException("请选择本机磁盘。");
        if (Recognized(path)) throw new IOException("这里是已有版本的程序目录，请选择上一级文件夹。");
        return path;
    }

    internal static bool Complete(string folder) {
        return folder != null && new[]{"MapInk.exe","python.exe","desktop.py",@"app\local_setup.py",@"web\index.html"}
            .All(file => File.Exists(Path.Combine(folder,file)));
    }
    internal static bool Recognized(string folder) {
        return folder != null && Regex.IsMatch(Path.GetFileName(folder), @"^[a-f0-9]{16}(-[a-f0-9]{8})?$")
            && File.Exists(Exe(folder)) && (File.Exists(Path.Combine(folder,"desktop.py"))
                || File.Exists(Path.Combine(folder,"MapInk-Setup.exe")));
    }
    internal static string Find(string root) {
        if (!Directory.Exists(root)) return null;
        return Directory.EnumerateDirectories(root).Where(Recognized)
            .OrderByDescending(Directory.GetCreationTimeUtc).FirstOrDefault();
    }
    internal static string Previous() {
        try {
            if (File.Exists(Record)) {
                string last = File.ReadAllText(Record).Trim();
                if (Regex.IsMatch(last, @"^[A-Za-z]:\\") && Recognized(last)) return last;
            }
        } catch (Exception) { /* Stale record. Still check for the original B6 layout. */ }
        return Find(Home);
    }
    static void Remember(string target) {
        Directory.CreateDirectory(Home);
        string temp = Record + "." + Guid.NewGuid().ToString("N");
        try {
            File.WriteAllText(temp, target);
            if (File.Exists(Record)) File.Replace(temp, Record, null);
            else File.Move(temp, Record);
        } finally { if (File.Exists(temp)) File.Delete(temp); }
    }

    static bool Verified(string file) {
        if (!File.Exists(file)) return false;
        using (var input = File.OpenRead(file))
        using (var sha = SHA256.Create())
            return BitConverter.ToString(sha.ComputeHash(input)).Replace("-", "").ToLowerInvariant() == Digest;
    }

    static void Download(string file, Action<int,string> progress, CancellationToken cancel) {
#if PACKAGE_TEST
        throw new IOException("Test network disabled");
#else
        ServicePointManager.SecurityProtocol = SecurityProtocolType.Tls12;
        var request = WebRequest.CreateHttp("https://www.python.org/ftp/python/3.14.11/" + Runtime);
        request.Timeout = request.ReadWriteTimeout = 30000;
        using (cancel.Register(request.Abort))
        using (var response = request.GetResponse())
        using (var input = response.GetResponseStream())
        using (var output = new FileStream(file,FileMode.CreateNew,FileAccess.Write)) {
            byte[] block = new byte[65536];
            int n;
            while ((n = input.Read(block,0,block.Length)) > 0) {
                cancel.ThrowIfCancellationRequested();
                output.Write(block,0,n);
                if (output.Length > 20000000) throw new IOException("组件大小异常，已停止下载。");
                int percent = response.ContentLength <= 0 ? 0 : (int)(40*output.Length/response.ContentLength);
                progress(5+Math.Min(40,percent), "下载运行环境   " + (output.Length/1048576.0).ToString("F1") + " MB");
            }
        }
#endif
    }

    internal static string Prepare(string input, string confirmed, Action<int,string> progress, CancellationToken cancel) {
        string root = Normalize(input);
        cancel.ThrowIfCancellationRequested();
        string existing = Find(root) ?? Previous();
        if (!String.Equals(existing,confirmed,StringComparison.OrdinalIgnoreCase))
            throw new IOException("安装记录有变化，请重新确认位置。");
        string target = Path.Combine(root, Build);
        if (Directory.Exists(target) || File.Exists(target))
            target += "-" + Guid.NewGuid().ToString("N").Substring(0,8);
        progress(3,"检查安装位置");
        if (new DriveInfo(Path.GetPathRoot(root)).AvailableFreeSpace < 180L*1024*1024)
            throw new IOException("请在所选磁盘上留出 180 MB 可用空间。");
        string stage = Path.Combine(root,"install-" + Guid.NewGuid().ToString("N"));
        Directory.CreateDirectory(stage);
        try {
            string runtime = Path.Combine(stage,Runtime);
            string source = Path.Combine(Path.GetDirectoryName(Self),Runtime);
            if (!Verified(source)) source = Path.Combine(Home,Runtime);
            if (!Verified(source) && existing != null) source = Path.Combine(existing,Runtime);
            if (Verified(source)) File.Copy(source,runtime);
            else Download(runtime,progress,cancel);
            cancel.ThrowIfCancellationRequested();
            progress(48,"校验运行环境");
            if (!Verified(runtime)) throw new IOException("运行环境校验失败，请重新下载完整安装包。");
            progress(56,"解压 Python 运行环境");
            ZipFile.ExtractToDirectory(runtime,stage);
            cancel.ThrowIfCancellationRequested();
            progress(73,"安装地图白板");
            using (var data = Assembly.GetExecutingAssembly().GetManifestResourceStream("payload"))
            using (var zip = new ZipArchive(data))
                zip.ExtractToDirectory(stage);
            File.Copy(Self,Path.Combine(stage,"MapInk-Setup.exe"));
            if (!Complete(stage)) throw new IOException("安装文件不完整，请重新获取安装包。");
            progress(93,"保存安装位置");
            cancel.ThrowIfCancellationRequested();
            Directory.Move(stage,target);
            try { Remember(target); }
            catch {
                // Only undo this call's newly committed directory if saving its location fails.
                if (!Directory.Exists(stage) && Path.GetDirectoryName(Path.GetFullPath(target)) == root)
                    Directory.Move(target,stage);
                throw;
            }
            return target;
        } finally {
            // Only the randomly named staging directory created by this call may be removed.
            if (Directory.Exists(stage) && Path.GetDirectoryName(Path.GetFullPath(stage)) == root &&
                (File.GetAttributes(stage) & FileAttributes.ReparsePoint) == 0)
                Directory.Delete(stage,true);
        }
    }

    internal static bool Shortcut(string target) {
        string path = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.DesktopDirectory),"MapInk.lnk");
        dynamic shell = Activator.CreateInstance(Type.GetTypeFromProgID("WScript.Shell"));
        dynamic link = shell.CreateShortcut(path);
        if (File.Exists(path)) {
            string old = link.TargetPath;
            if (Path.GetFileName(old) != "MapInk.exe" || !Recognized(Path.GetDirectoryName(old))) return false;
        }
        link.TargetPath = Exe(target);
        link.WorkingDirectory = target;
        link.Save();
        return true;
    }
}
