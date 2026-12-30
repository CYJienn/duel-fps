import { spawn } from 'node:child_process';

/**
 * Windows runs programs without a window on its energy-saving cores. When other programs fill those, the test
 * server, the added delay and the test browsers fall seconds behind while the rest of the computer has time to
 * spare, and tests fail for no fault of the game. This asks for normal speed for the programs of this test run
 * and no others: it follows them from the parent down, so a Chrome that somebody uses is left alone.
 */
const SCRIPT = `
$ProgressPreference = 'SilentlyContinue'
Add-Type @'
using System; using System.Runtime.InteropServices;
public static class Speed {
  [StructLayout(LayoutKind.Sequential)] struct State { public uint Version, ControlMask, StateMask; }
  [DllImport("kernel32.dll", SetLastError=true)] static extern bool SetProcessInformation(IntPtr h, int what, ref State s, int size);
  public static bool Normal(IntPtr h) { var s = new State { Version = 1, ControlMask = 1, StateMask = 0 }; return SetProcessInformation(h, 4, ref s, Marshal.SizeOf(typeof(State))); }
}
'@
$ours = @{ ROOT = $true }
$known = @{}
[void][Speed]::Normal((Get-Process -Id $PID).Handle)
[void][Speed]::Normal((Get-Process -Id ROOT).Handle)
$first = $true
while (Get-Process -Id ROOT -ErrorAction SilentlyContinue) {
  $new = Get-Process node, cmd, workerd, chrome -ErrorAction SilentlyContinue | Where-Object { -not $known[$_.Id] }
  if ($new) {
    $all = Get-CimInstance Win32_Process -Filter "Name='node.exe' or Name='cmd.exe' or Name='workerd.exe' or Name='chrome.exe'" -Property ProcessId, ParentProcessId | Sort-Object ProcessId
    # A child can have a smaller number than its parent, so look until nothing more is found.
    do {
      $found = $false
      foreach ($p in $all) {
        $id = [int]$p.ProcessId
        if ($ours[$id] -or -not $ours[[int]$p.ParentProcessId]) { continue }
        $ours[$id] = $found = $true
        try { [void][Speed]::Normal((Get-Process -Id $id -ErrorAction Stop).Handle) } catch {}
      }
    } while ($found)
    foreach ($p in $all) { $known[[int]$p.ProcessId] = $true }
  }
  if ($first) { "$($ours.Count)"; $first = $false }
  Start-Sleep -Milliseconds 700
}
`;

/** Runs once, after the local server has started. What it returns runs at the end. */
export default async function setup(): Promise<(() => void) | void> {
  if (process.platform !== 'win32') return;
  const helper = spawn('powershell', ['-NoProfile', '-EncodedCommand', Buffer.from(SCRIPT.replaceAll('ROOT', String(process.pid)), 'utf16le').toString('base64')],
    { stdio: ['ignore', 'pipe', 'ignore'] });
  const count = await Promise.race([
    new Promise<string>((done) => helper.stdout.once('data', (d) => done(String(d).trim()))),
    new Promise<string>((done) => helper.once('exit', () => done(''))),
    new Promise<string>((done) => setTimeout(done, 45_000, '')),
  ]);
  console.log(count ? `Normal speed for the ${count} programs of this test run, and for its browsers` : 'This test run may be slow: Windows gave it no normal speed');
  return () => void helper.kill();
}
