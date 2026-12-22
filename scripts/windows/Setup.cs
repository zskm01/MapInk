using System;
using System.Diagnostics;
using System.IO;
using System.Net;
using System.Reflection;
using System.Threading;
using System.Threading.Tasks;
using System.Windows;
using System.Windows.Controls;
using System.Windows.Markup;
using Forms = System.Windows.Forms;

[assembly: System.Reflection.AssemblyFileVersion("0.2.0.1")]
[assembly: System.Reflection.AssemblyInformationalVersion("0.2.0-beta.1")]

class Setup {
    readonly Grid root;
    readonly Window window;
    readonly TextBox folder;
    readonly Button action, back, open;
    string existing, installed, confirmedRoot;
    CancellationTokenSource job;
    bool busy { get { return job != null; } }
    T Get<T>(string name) where T : FrameworkElement { return (T)root.FindName(name); }
    void Label(string name, string text) { Get<TextBlock>(name).Text = text; }
    void Show(string name, bool value) {
        Get<FrameworkElement>(name).Visibility = value ? Visibility.Visible : Visibility.Collapsed;
    }
    void Notify(string title, string path) {
        Show("Notice", path != null);
        Label("NoticeTitle",title);
        Label("Location",path);
    }
    internal static Grid Load() {
        using (var stream = Assembly.GetExecutingAssembly().GetManifestResourceStream("setup"))
            return (Grid)XamlReader.Load(stream);
    }

    internal Setup(Grid view, Window owner) {
        root = view;
        window = owner;
        folder = Get<TextBox>("Folder");
        action = Get<Button>("Action");
        back = Get<Button>("Back");
        open = Get<Button>("Open");
        existing = Install.Previous();
        folder.Text = existing == null ? Install.Home : Path.GetDirectoryName(existing);
        Get<Button>("Browse").Click += delegate {
            using (var picker = new Forms.FolderBrowserDialog()) {
                picker.Description = "选择 MapInk 安装位置";
                if (Directory.Exists(folder.Text)) picker.SelectedPath = folder.Text;
                if (picker.ShowDialog() == Forms.DialogResult.OK) folder.Text = picker.SelectedPath;
            }
        };
        open.Click += delegate { Launch(existing); };
        action.PreviewMouseLeftButtonDown += (s,e) => { if (e.ClickCount > 1) e.Handled = true; };
        action.Click += delegate { Proceed(); };
        back.Click += delegate {
            if (busy) Cancel();
            else if (confirmedRoot != null) Edit();
            else window.Close();
        };
        if (window != null) window.Closing += (s,e) => {
            if (busy) { e.Cancel = true; Cancel(); }
        };
        Edit();
    }

    internal void Edit() {
        confirmedRoot = null;
        Label("Heading",existing == null ? "安装 MapInk" : "已检测到 MapInk");
        Label("Intro",existing == null ? "为当前用户安装。缺少运行环境时将自动联网下载。" :
            "可以继续使用原版本，也可以选择位置单独安装。原有草稿和地图配置会保留。");
        Label("Feedback","");
        Show("Choices",true);
        Show("Work",false);
        Show("Open",Install.Complete(existing));
        Notify(Install.Complete(existing) ? "已安装的位置" : "检测到不完整的安装",existing);
        action.Content = existing == null ? "开始安装" : "继续安装…";
        Show("Action",true);
        back.Content = "取消";
        back.IsEnabled = true;
    }

    internal bool Review() {
        string location = Install.Normalize(folder.Text);
        string found = Install.Find(location) ?? Install.Previous();
        if (found != null && (confirmedRoot != location || existing != found)) {
            existing = found;
            confirmedRoot = location;
            Show("Choices",false);
            Show("Open",Install.Complete(found));
            Label("Heading","确认再次安装？");
            string shortcut = Get<CheckBox>("Link").IsChecked == true ?
                "桌面快捷方式将指向这次安装的版本。" : "桌面快捷方式保持不变。";
            Label("Intro","将创建新的版本文件夹，旧版本仍可使用。" + shortcut);
            Notify("已检测到安装记录",found + "\n\n新安装位置\n" + location);
            back.Content = "返回";
            action.Content = "确认安装";
            return false;
        }
        existing = found;
        confirmedRoot = location;
        return true;
    }

    void Cancel() {
        if (!back.IsEnabled) return;
        back.IsEnabled = false;
        Label("Stage","正在取消…");
        job.Cancel();
    }
    void Progress(int percent, string text) {
        root.Dispatcher.Invoke(new Action(delegate {
            if (job.IsCancellationRequested) return;
            Label("Stage",text);
            Get<Border>("Bar").Width = Get<Grid>("Rail").ActualWidth * percent / 100;
            if (percent >= 93) back.IsEnabled = false;
        }));
    }
    void Launch(string target) {
        try {
            if (!Install.Complete(target)) throw new IOException("组件不完整，请重新安装。");
            Process.Start(new ProcessStartInfo(Install.Exe(target)) {
                WorkingDirectory = target, UseShellExecute = true
            });
            window.Close();
        } catch (Exception error) { Label("Feedback","无法启动。" + error.Message); }
    }

    async void Proceed() {
        if (busy) return;
        if (installed != null) { Launch(installed); return; }
        Label("Feedback","");
        try {
            if (!Review()) return;
            using (var gate = new Mutex(false,@"Local\MapInk-install-and-run")) {
                bool acquired;
                try { acquired = gate.WaitOne(0); } catch (AbandonedMutexException) { acquired = true; }
                if (!acquired) throw new IOException("MapInk 正在运行或安装。请先退出原窗口，再重新安装。");
                try {
                    job = new CancellationTokenSource();
                    Show("Choices",false); Show("Open",false); Show("Action",false);
                    Show("Notice",false); Show("Work",true);
                    Label("Heading","正在安装 MapInk");
                    Label("Intro",confirmedRoot);
                    back.Content = "取消安装";
                    installed = await Task.Run(() => Install.Prepare(confirmedRoot,existing,Progress,job.Token));
                } finally {
                    gate.ReleaseMutex();
                }
            }
        } catch (Exception error) {
            bool cancelled = busy && job.IsCancellationRequested;
            Edit();
            Label("Feedback",cancelled ? "安装已取消。" :
                error is UnauthorizedAccessException ? "此位置没有写入权限，请换一个文件夹。" :
                error is WebException ? "下载失败，请检查网络后重试，或使用完整安装包。" : error.Message);
            return;
        } finally {
            if (busy) { job.Dispose(); job = null; }
        }
        confirmedRoot = null;
        Show("Work",false); Show("Action",true);
        action.Content = "打开 MapInk";
        back.Content = "完成";
        back.IsEnabled = true;
        Label("Heading","安装完成");
        Label("Intro","启动后，默认浏览器将打开地图白板。请保留服务控制窗口。");
        Notify("程序位置",Install.Exe(installed));
        if (Get<CheckBox>("Link").IsChecked == true) {
            try {
                if (!Install.Shortcut(installed)) {
                    Label("Feedback","保留了已有的同名快捷方式。请从上方位置启动。");
                    return;
                }
            } catch (Exception) {
                Label("Feedback","未能创建快捷方式，请从上方位置启动。");
                return;
            }
        }
        if (Get<CheckBox>("Run").IsChecked == true) Launch(installed);
    }

#if !PACKAGE_TEST
    [STAThread]
    static int Main() {
        try {
            var app = new Application();
            var screen = SystemParameters.WorkArea;
            var window = new Window { Title="MapInk 安装 · v0.2.0-beta.1", Width=Math.Min(790,screen.Width),
                Height=Math.Min(540,screen.Height), WindowStartupLocation=WindowStartupLocation.CenterScreen,
                ResizeMode=ResizeMode.CanMinimize };
            var view = Load();
            window.Content = view;
            new Setup(view,window);
            return app.Run(window);
        } catch (Exception error) {
            MessageBox.Show(error.Message,"MapInk 安装",MessageBoxButton.OK,MessageBoxImage.Error);
            return 1;
        }
    }
#endif
}
