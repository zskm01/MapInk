using System;
using System.Diagnostics;
using System.IO;
using System.Text;
using System.Threading;

// The daily launcher stays attached to the visible console, including Python's Q/Y controls.
[assembly: System.Reflection.AssemblyFileVersion("0.2.0.1")]
[assembly: System.Reflection.AssemblyInformationalVersion("0.2.0-beta.1")]

class Launcher {
    const string Build = "$BUILD";

    static int Main() {
        Console.OutputEncoding = Encoding.UTF8;
        Console.Title = "MapInk · 地图白板";
        using (var gate = new Mutex(false, @"Local\MapInk-install-and-run")) {
            try {
                bool acquired;
                try { acquired = gate.WaitOne(0); } catch (AbandonedMutexException) { acquired = true; }
                var current = Instance.Detect();
                if (current == Instance.Kind.Unknown)
                    throw new IOException("3100 已占用，但无法确认是就绪的 MapInk。请检查占用程序或稍后重试，未停止任何进程。");
                if (current == Instance.Kind.Source) {
                    Console.WriteLine("源码版 MapInk 正在使用 3100。回车打开现有白板（使用项目配置）。");
                    Console.WriteLine("如需安装版密钥，输入 Q 退出，保存草稿后在源码版的两个终端按 Ctrl+C 停止服务，再打开安装版。");
                    if (Console.ReadLine() != "") return 0;
                }
                if (current != Instance.Kind.Free) {
                    Process.Start(Instance.Address);
                    return 0;
                }
                if (!acquired) throw new IOException("另一个 MapInk 正在安装或启动，请稍后重试。");
                string directory = AppDomain.CurrentDomain.BaseDirectory;
                foreach (string file in new[] { "python.exe", "desktop.py", @"web\index.html", @"app\local_setup.py" }) {
                    if (!File.Exists(Path.Combine(directory, file))) {
                        string setup = Path.Combine(directory, "MapInk-Setup.exe");
                        if (!File.Exists(setup)) throw new IOException("组件不完整，请重新运行 MapInk-Setup.exe。");
                        gate.ReleaseMutex();
                        Process.Start(setup);
                        return 0;
                    }
                }
                Console.WriteLine("正在启动本机白板…");
                var start = new ProcessStartInfo(Path.Combine(directory, "python.exe"), "-B desktop.py " + Build);
                start.WorkingDirectory = directory;
                start.UseShellExecute = false;
                start.EnvironmentVariables["MAPINK_DATA_HOME"] = Path.Combine(
                    Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData), "MapInk");
                using (var service = Process.Start(start)) {
                    service.WaitForExit();
                    if (service.ExitCode == 0) return 0;
                    throw new IOException("服务无法启动。请检查 3100 端口及组件完整性。");
                }
            } catch (Exception e) {
                Console.WriteLine("\n" + e.Message);
                Console.WriteLine("如有其他 MapInk 窗口，请先检查其状态。按回车退出。");
                Console.ReadLine();
                return 1;
            }
        }
    }
}
