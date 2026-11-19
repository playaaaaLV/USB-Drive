using System.Diagnostics;
using System.Net;
using System.Net.NetworkInformation;
using System.Security.Cryptography;
using System.Text.Json;

namespace UsbDriveInstaller;
internal static class Program
{
    [STAThread] static void Main(string[] args)
    {
        if (args.Contains("--check") || args.Contains("--install"))
        {
            try
            {
                string Value(string key) { int i = Array.IndexOf(args, key); return i >= 0 && i + 1 < args.Length ? args[i + 1] : ""; }
                var runner = new Runner();
                var ip = Value("--tv");
                var check = runner.Check(ip).GetAwaiter().GetResult();
                string result = check.Json;
                if (args.Contains("--install")) result = runner.Install(ip, string.IsNullOrWhiteSpace(Value("--certificate")) ? "Automatic" : Value("--certificate"), args.Contains("--allow-remove")).GetAwaiter().GetResult().Json;
                File.WriteAllText(Path.Combine(Runner.Data, "last-result.json"), result);
            }
            catch (Exception e) { Directory.CreateDirectory(Runner.Data); File.WriteAllText(Path.Combine(Runner.Data,"last-result.json"),e is BackendException be ? be.Result.Json : JsonSerializer.Serialize(new {ok=false,error=e.Message})); Environment.ExitCode=1; }
            return;
        }
        ApplicationConfiguration.Initialize();
        Application.Run(new MainForm());
    }
}
internal record Result(int Code, string Json)
{
    public JsonElement Root => JsonDocument.Parse(Json).RootElement.Clone();
}
internal sealed class BackendException(Result result) : Exception(result.Root.TryGetProperty("error", out var error) ? error.GetString() ?? "Operation failed" : "Operation failed") { public Result Result { get; } = result; }
internal sealed class Runner
{
    public static string Data => Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData), "USB Drive Installer");
    static string Base => AppContext.BaseDirectory;
    public async Task<Result> Run(params string[] args)
    {
        Directory.CreateDirectory(Data);
        var start = new ProcessStartInfo(Path.Combine(Base,"backend","apps2samsung-cli.exe")) { UseShellExecute=false, CreateNoWindow=true, RedirectStandardOutput=true, RedirectStandardError=true, WorkingDirectory=Base };
        foreach (var arg in args.Concat(new[]{"--data-dir",Data,"--json","--plain"})) start.ArgumentList.Add(arg);
        start.Environment["NO_COLOR"]="1";
        using var process = Process.Start(start) ?? throw new IOException("Backend could not start");
        var stdout = process.StandardOutput.ReadToEndAsync();
        var stderr = process.StandardError.ReadToEndAsync();
        using var timeout = new CancellationTokenSource(TimeSpan.FromMinutes(12));
        try { await process.WaitForExitAsync(timeout.Token); }
        catch (OperationCanceledException) { process.Kill(true); throw new IOException("Operation timed out"); }
        var json = await stdout;
        var progress = await stderr;
        File.WriteAllText(Path.Combine(Data,"last-operation.log"), progress + Environment.NewLine + json);
        File.WriteAllText(Path.Combine(Data,"last-result.json"), json);
        try { using var doc=JsonDocument.Parse(json); }
        catch { throw new IOException("Backend returned an invalid response"); }
        var result = new Result(process.ExitCode,json);
        if(result.Code!=0) throw new BackendException(result);
        return result;
    }
    public async Task<Result> Check(string ip)
    {
        if (!IPAddress.TryParse(ip,out var address) || address.AddressFamily!=System.Net.Sockets.AddressFamily.InterNetwork) throw new IOException("Invalid IPv4 address");
        if (IPAddress.IsLoopback(address) || NetworkInterface.GetAllNetworkInterfaces().SelectMany(n => n.GetIPProperties().UnicastAddresses).Any(a => a.Address.Equals(address)))
            throw new IOException("This is the computer's IP address");
        var result=await Run("tv",ip);
        var root=result.Root;
        if (!root.TryGetProperty("duid",out var duid) || string.IsNullOrWhiteSpace(duid.GetString())) throw new IOException("DUID unavailable");
        if (!root.GetProperty("tv").GetProperty("ready").GetBoolean()) throw new IOException("TV is not ready");
        return result;
    }
    public async Task<Result> Install(string ip,string certificate,bool allowRemove=false)
    {
        var file=Path.Combine(Base,"payload","USB-Drive-1.0.0.wgt");
        using(var stream=File.OpenRead(file))
          if(Convert.ToHexString(SHA256.HashData(stream)).ToLowerInvariant()!=PackageHash.Sha256) throw new IOException("Package checksum mismatch");
        bool useTizen=certificate=="Existing Tizen" || certificate=="Tizen";
        var args=new List<string>{"install",file,"--tv",ip,"--launch","--yes",useTizen?"--tizen-cert":"--samsung-cert"};
        if(useTizen)args.Add("public");
        if(allowRemove)args.Add("--allow-remove");
        var result=await Run(args.ToArray());
        if(!result.Root.TryGetProperty("ok",out var ok)||!ok.GetBoolean())throw new BackendException(result);
        return result;
    }
}
internal sealed class MainForm : Form
{
    readonly TextBox ip=new(){Width=260};
    readonly Label model=new(){AutoSize=true,Text="—"},duid=new(){AutoSize=true,Text="—"},status=new(){AutoSize=true,MaximumSize=new Size(350,0),Text="Ready"};
    readonly ComboBox cert=new(){DropDownStyle=ComboBoxStyle.DropDownList,Width=260};
    readonly Button check=new(){Text="Connect",AutoSize=true},install=new(){Text="Install USB Drive",AutoSize=true},help=new(){Text="Help",AutoSize=true};
    readonly Runner runner=new(); bool busy;
    public MainForm()
    {
        Text="USB Drive Installer"; ClientSize=new(560,340); MinimumSize=new(570,370); StartPosition=FormStartPosition.CenterScreen; Font=new("Segoe UI",11);
        cert.Items.AddRange(new object[]{"Automatic","Existing Tizen","Samsung"});cert.SelectedIndex=0;
        var layout=new TableLayoutPanel{Dock=DockStyle.Fill,Padding=new Padding(24),ColumnCount=2,RowCount=6};
        layout.ColumnStyles.Add(new ColumnStyle(SizeType.Absolute,130));layout.ColumnStyles.Add(new ColumnStyle(SizeType.Percent,100));
        void Row(string label,Control control,int row){layout.Controls.Add(new Label{Text=label,AutoSize=true,Margin=new Padding(0,8,12,8)},0,row);control.Margin=new Padding(0,6,0,6);layout.Controls.Add(control,1,row);}
        Row("TV IP address",ip,0);Row("Model",model,1);Row("DUID",duid,2);Row("Certificate",cert,3);Row("Status",status,4);
        var actions=new FlowLayoutPanel{AutoSize=true,Dock=DockStyle.Fill};actions.Controls.AddRange(new Control[]{check,install,help});layout.Controls.Add(actions,0,5);layout.SetColumnSpan(actions,2);Controls.Add(layout);
        try{ip.Text=File.ReadAllText(Path.Combine(Runner.Data,"last-ip.txt")).Trim();}catch{}
        check.Click+=async(_,_)=>await Execute(false);
        install.Click+=async(_,_)=>await Execute(true);
        help.Click+=(_,_)=>ShowHelp();
        FormClosing+=(_,e)=>{if(busy)e.Cancel=true;};
    }
    async Task Execute(bool doInstall)
    {
        busy=true;check.Enabled=install.Enabled=ip.Enabled=cert.Enabled=false;
        bool connected=false;
        try
        {
            status.Text="Connecting…";
            var result=await runner.Check(ip.Text.Trim());
            model.Text=result.Root.GetProperty("tv").GetProperty("model").GetString();
            duid.Text=result.Root.GetProperty("duid").GetString();
            File.WriteAllText(Path.Combine(Runner.Data,"last-ip.txt"),ip.Text.Trim());
            status.Text="Connected";
            connected=true;
            if(doInstall)
            {
                status.Text="Signing and installing…";
                try{await InstallSelected();}
                catch(BackendException e) when(e.Result.Json.Contains("--allow-remove",StringComparison.Ordinal))
                {
                    status.Text="Replacement required";
                    if(MessageBox.Show(this,"Replace the installed USB Drive? Its thumbnail cache will be deleted.","Replace USB Drive",MessageBoxButtons.YesNo,MessageBoxIcon.Question,MessageBoxDefaultButton.Button2)!=DialogResult.Yes)return;
                    status.Text="Signing and installing…";
                    await InstallSelected(true);
                }
                status.Text="Installed";
            }
        }
        catch(Exception e)
        {
            var message=e.Message;
            status.Text=e is BackendException
                ? message.Contains("No Samsung TV answers",StringComparison.OrdinalIgnoreCase) ? "TV not reachable"
                : message.Contains("certificate",StringComparison.OrdinalIgnoreCase) ? "Certificate rejected"
                : connected ? "Installation failed" : "Connection failed"
                : message;
            Directory.CreateDirectory(Runner.Data);
            var detail=e is BackendException be ? be.Result.Json : JsonSerializer.Serialize(new {ok=false,error=message});
            File.WriteAllText(Path.Combine(Runner.Data,"last-result.json"),detail);
            if(e is not BackendException) File.WriteAllText(Path.Combine(Runner.Data,"last-operation.log"),detail);
        }
        finally{busy=false;check.Enabled=install.Enabled=ip.Enabled=cert.Enabled=true;}
    }
    async Task InstallSelected(bool allowRemove=false)
    {
        try { await runner.Install(ip.Text.Trim(),cert.Text,allowRemove); }
        catch(BackendException e) when(cert.Text=="Automatic" &&
            (e.Result.Json.Contains("Check certificate error",StringComparison.OrdinalIgnoreCase) ||
             e.Result.Json.Contains("Invalid certificate chain",StringComparison.OrdinalIgnoreCase) ||
             e.Result.Json.Contains("Existing Tizen profile unavailable",StringComparison.OrdinalIgnoreCase)))
        {
            cert.SelectedItem="Samsung";
            status.Text="Samsung sign-in and signing…";
            await runner.Install(ip.Text.Trim(),"Samsung",allowRemove);
        }
    }
    void ShowHelp()
    {
        var form=new Form{Text="Help",Size=new(720,560),StartPosition=FormStartPosition.CenterParent};
        var text=new TextBox{Multiline=true,ReadOnly=true,ScrollBars=ScrollBars.Vertical,Dock=DockStyle.Fill,Font=new("Segoe UI",10)};
        text.Text="Enable Developer Mode in TV Apps (12345), enter this computer's LAN IP and restart the TV. Both devices must be on the same network. Host PC IP in Developer Mode is the computer's address, not the TV's. The TV address is listed under Settings > General > Network > Network Status > IP Settings. Enter the TV IP and press Connect or Install USB Drive.\r\n\r\nAutomatic creates or reuses a Samsung certificate for the TV. When no Samsung profile exists, it opens Samsung Account sign-in. A legacy Tizen profile is used only when Existing Tizen is selected explicitly. New profiles require internet and your Samsung account. No SDK signing keys are bundled. Saved-profile updates were tested on Q80T/Tizen 5.5; fresh Samsung provisioning and other TV models remain unverified here. Signature validation remains enabled.\r\n\r\nSigning keys stay under LocalAppData/USB Drive Installer. Keep this folder for later updates; do not publish it. Windows x64; no Studio or separately installed .NET required. No PC is needed after installation.\r\n\r\nA conflicting author certificate may require replacing the old USB Drive; this deletes its thumbnail cache but does not delete USB files.\r\n\r\nInstaller 1.0.0 (GPL-3.0-or-later). Backend: Apps2Samsung 3.3.1-usbdrive (modified; SDK signing assets removed). Licenses and source bundle accompany this download.\r\n\r\nLast operation:\r\n";
        try{text.Text+=File.ReadAllText(Path.Combine(Runner.Data,"last-operation.log"));}catch{}
        form.Controls.Add(text);form.Show(this);
    }
}



