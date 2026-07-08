$enc = [System.Text.Encoding]::GetEncoding("iso-8859-1")
$files = Get-ChildItem "kf3-unpacked\word\embeddings" -Filter "*.bin"
foreach ($f in $files) {
    $b = [System.IO.File]::ReadAllBytes($f.FullName)
    $str = $enc.GetString($b)
    $idx = $str.IndexOf('%PDF')
    Write-Host "$($f.Name) - Size: $($b.Length), PDF Index: $idx"
    if ($idx -ge 0) {
        $pdfBytes = $b[$idx..($b.Length-1)]
        $outPath = "assets\brochures\$($f.BaseName).pdf"
        [System.IO.File]::WriteAllBytes($outPath, $pdfBytes)
        Write-Host "  -> Saved $outPath ($($pdfBytes.Length) bytes)"
    }
}
