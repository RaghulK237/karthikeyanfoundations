$path1 = Resolve-Path "kf2-unpacked\word\embeddings\oleObject1.bin"
$b1 = [System.IO.File]::ReadAllBytes($path1.Path)
$enc = [System.Text.Encoding]::GetEncoding("iso-8859-1")
$str1 = $enc.GetString($b1)
$idx1 = $str1.IndexOf('%PDF')
Write-Host "oleObject1 size: $($b1.Length), PDF index: $idx1"
if ($idx1 -ge 0) {
    $pdf1 = $b1[$idx1..($b1.Length-1)]
    [System.IO.File]::WriteAllBytes("assets\brochures\vasantham.pdf", $pdf1)
    Write-Host "Saved vasantham.pdf"
}

$path2 = Resolve-Path "kf2-unpacked\word\embeddings\oleObject2.bin"
$b2 = [System.IO.File]::ReadAllBytes($path2.Path)
$str2 = $enc.GetString($b2)
$idx2 = $str2.IndexOf('%PDF')
Write-Host "oleObject2 size: $($b2.Length), PDF index: $idx2"
if ($idx2 -ge 0) {
    $pdf2 = $b2[$idx2..($b2.Length-1)]
    [System.IO.File]::WriteAllBytes("assets\brochures\vaishnavi.pdf", $pdf2)
    Write-Host "Saved vaishnavi.pdf"
}
