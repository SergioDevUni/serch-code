# Run separately from setup and updates, as the signed-in Windows user.
$ErrorActionPreference = 'Stop'

function Copy-ProfileTree([string]$Source, [string]$Destination) {
    if (-not [IO.Directory]::Exists($Source)) { return }
    $folder = [IO.DirectoryInfo]::new($Source)
    if ($folder.Attributes -band [IO.FileAttributes]::ReparsePoint) {
        throw "Cannot import a linked directory at $Source"
    }
    [void][IO.Directory]::CreateDirectory($Destination)
    foreach ($item in $folder.EnumerateFileSystemInfos()) {
        if ($item.Attributes -band [IO.FileAttributes]::ReparsePoint) { continue }
        $target = [IO.Path]::Combine($Destination, $item.Name)
        if ($item -is [IO.DirectoryInfo]) {
            Copy-ProfileTree $item.FullName $target
        } else {
            [IO.File]::Copy($item.FullName, $target, $false)
        }
    }
}

function Import-SerchProfile([string]$UserRoot, [string]$Roaming) {
    $source = Join-Path $UserRoot '.t3'
    $data = Join-Path $UserRoot '.serch-code'
    $profile = Join-Path $Roaming 'serch-code'
    $database = 'userdata\statev2.sqlite'
    if (-not [IO.File]::Exists((Join-Path $source $database))) {
        throw 'No T3 Code history was found in the default Windows profile.'
    }
    if (Get-Process -Name 'T3 Code*','Serch Code*' -ErrorAction SilentlyContinue) {
        throw 'Close both desktop apps before importing.'
    }
    foreach ($root in @($source, $data, $profile)) {
        if ([IO.Directory]::Exists($root) -and
            ([IO.File]::GetAttributes($root) -band [IO.FileAttributes]::ReparsePoint)) {
            throw "Cannot import with a linked profile at $root"
        }
    }

    $id = [Guid]::NewGuid().ToString('N')
    $backups = @()
    $installed = @()
    $locks = @()
    try {
        # Reject active database writers and keep new writers out while copying.
        foreach ($root in @($source, $data)) {
            $file = Join-Path $root $database
            if ([IO.File]::Exists($file)) {
                $locks += [IO.File]::Open($file, 'Open', 'Read', [IO.FileShare]::Read -bor [IO.FileShare]::Delete)
            }
        }
        Copy-ProfileTree "$source\userdata" "$data.import-$id\userdata"
        Copy-ProfileTree "$source\workflows" "$data.import-$id\workflows"
        Copy-ProfileTree "$Roaming\t3code-v2" "$profile.import-$id"
        [void][IO.Directory]::CreateDirectory("$profile.import-$id")
        if (-not [IO.File]::Exists("$data.import-$id\$database")) {
            throw 'The source database could not be copied.'
        }
        # Windows will not rename a profile while a child file is open.
        foreach ($handle in $locks) { $handle.Dispose() }
        $locks = @()
        foreach ($root in @($data, $profile)) {
            if ([IO.Directory]::Exists($root)) {
                [IO.Directory]::Move($root, "$root.backup-$id")
                $backups += $root
            }
            [IO.Directory]::Move("$root.import-$id", $root)
            $installed += $root
        }
    } catch {
        foreach ($root in $installed) { [IO.Directory]::Move($root, "$root.import-$id") }
        foreach ($root in $backups) { [IO.Directory]::Move("$root.backup-$id", $root) }
        throw
    } finally {
        foreach ($handle in $locks) { $handle.Dispose() }
    }
    foreach ($root in $backups) { "$root.backup-$id" }
}

Add-Type -AssemblyName PresentationFramework
$title = 'Serch Code - Import T3 Code data'
$question = @"
Copy T3 Code history, settings, saved sign-ins and scheduled tasks into Serch Code?

Close both apps and their servers first. The original files will stay in place. Running both apps could run copied tasks twice.

This replaces your Serch Code profile after saving a backup. It does not merge histories.
"@
if ([Windows.MessageBox]::Show($question, $title, 'YesNo', 'Question', 'No') -ne 'Yes') { return }
try {
    $backups = @(Import-SerchProfile ([Environment]::GetFolderPath('UserProfile')) ([Environment]::GetFolderPath('ApplicationData')))
    $message = 'Import complete. Open Serch Code to review the copied data.'
    if ($backups.Count) { $message += [Environment]::NewLine + 'Backups' + [Environment]::NewLine + ($backups -join [Environment]::NewLine) }
    [void][Windows.MessageBox]::Show($message, $title, 'OK', 'Information')
} catch {
    [void][Windows.MessageBox]::Show($_.Exception.Message, $title, 'OK', 'Error')
    exit 1
}
