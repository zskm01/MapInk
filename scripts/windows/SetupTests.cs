using System;
using System.IO;
using System.Threading;
using System.Windows;
using System.Windows.Controls;

class SetupTests {
    static void Check(bool condition) {
        if (!condition) throw new Exception("Installer check failed");
    }
    static void Reject(Action action) {
        try { action(); } catch (IOException) { return; }
        throw new Exception("Expected installer rejection");
    }
    static void Quiet(int step, string name) {}
    static void CheckLayout(Grid view) {
        foreach (var size in new[]{ new Size(772,500), new Size(700,405) }) {
            view.Measure(size);
            view.Arrange(new Rect(size));
            var primary = (Button)view.FindName("Action");
            var secondary = (Button)view.FindName("Back");
            var launch = (Button)view.FindName("Open");
            Check(primary.ActualWidth >= 105 && primary.TranslatePoint(new Point(),view).X +
                  primary.ActualWidth <= size.Width);
            if (launch.IsVisible || launch.Visibility == Visibility.Visible) {
                Check(launch.ActualWidth >= 108 && launch.TranslatePoint(new Point(),view).X +
                      launch.ActualWidth <= secondary.TranslatePoint(new Point(),view).X);
            }
        }
    }

    [STAThread]
    static void Main() {
        var routes = new System.Collections.Generic.Dictionary<string,string> {
            {"api/health/ready", "{\"service\":\"mapink-api\",\"status\":\"ready\"}"},
            {"api/identity", "{\"service\":\"mapink-web\",\"milestone\":\"board-1\",\"editor\":\"B6\"}"},
            {"api/edition", ""}
        };
        Check(Instance.Identify(path => routes[path]) == Instance.Kind.Source);
        routes["api/identity"] = "<html>other</html>";
        Check(Instance.Identify(path => routes[path]) == Instance.Kind.Unknown);
        routes["api/edition"] = "0123456789abcdef";
        Check(Instance.Identify(path => routes[path]) == Instance.Kind.Desktop);
        routes["api/health/ready"] = "{}";
        Check(Instance.Identify(path => routes[path]) == Instance.Kind.Unknown);
        string custom = Path.Combine(AppDomain.CurrentDomain.BaseDirectory,"工作 盘","地图白板");
        Reject(() => Install.Normalize(@"relative\MapInk"));
        Reject(() => Install.Normalize(@"C:\"));
        Reject(() => Install.Normalize(Install.Self));
        var grid = Setup.Load();
        var ui = new Setup(grid,null);
        var folder = (TextBox)grid.FindName("Folder");
        CheckLayout(grid);
        Check(folder.Text == Install.Home && ui.Review() && !Directory.Exists(Install.Home));
        string first = Install.Prepare(Install.Home,null,Quiet,CancellationToken.None);
        Check(Install.Complete(first) && Install.Previous() == first);
        Reject(() => Install.Normalize(first));
        File.Delete(Path.Combine(Install.Home,"install-location.txt"));
        Check(Install.Previous() == first); // B6 had no location record.
        File.WriteAllText(Path.Combine(Install.Home,"map-config.bin"),"fixture");
        File.WriteAllText(Path.Combine(first,"keep.txt"),"old");
        grid = Setup.Load();
        ui = new Setup(grid,null);
        folder = (TextBox)grid.FindName("Folder");
        CheckLayout(grid);
        folder.Text = custom;
        Check(!ui.Review() && !Directory.Exists(custom));
        CheckLayout(grid);
        ui.Edit();
        Check(!ui.Review() && ui.Review());
        Reject(() => Install.Prepare(custom,null,Quiet,CancellationToken.None));
        var stop = new CancellationTokenSource();
        try {
            Install.Prepare(custom,first,(i,name) => { if (i==56) stop.Cancel(); },stop.Token);
            throw new Exception("Cancelled install completed");
        } catch (OperationCanceledException) {}
        Check(Directory.GetFileSystemEntries(custom).Length == 0 && Install.Previous()==first);
        string next = Install.Prepare(custom,first,Quiet,CancellationToken.None);
        Check(Install.Complete(next) && Install.Previous() == next);
        Check(File.ReadAllText(Path.Combine(Install.Home,"map-config.bin"))=="fixture");
        Check(!File.Exists(Path.Combine(custom,"map-config.bin")));
        Check(File.Exists(Path.Combine(first,"keep.txt")));
        grid = Setup.Load();
        ui = new Setup(grid,null);
        Check(((TextBox)grid.FindName("Folder")).Text==custom && !ui.Review());
        string another = Install.Prepare(custom,next,Quiet,CancellationToken.None);
        Check(another!=next && Install.Complete(next) && Install.Complete(another));
        File.Delete(Path.Combine(another,"desktop.py"));
        Check(!Install.Complete(another) && Install.Previous() == another);
        File.WriteAllText(Install.Runtime,"invalid");
        File.Delete(Path.Combine(another,Install.Runtime));
        Reject(() => Install.Prepare(custom,another,Quiet,CancellationToken.None));
        File.WriteAllText("stage.txt",next);
        Console.WriteLine("Setup layout, path, duplicate, cancellation and retention checks passed");
    }
}
