$relsXml = [xml](Get-Content "kf3-unpacked\word\_rels\document.xml.rels")
$rels = @{}
foreach ($rel in $relsXml.Relationships.Relationship) {
    $rels[$rel.Id] = $rel.Target
}

$docXml = [xml](Get-Content "kf3-unpacked\word\document.xml")
$nsManager = New-Object System.Xml.XmlNamespaceManager($docXml.NameTable)
$nsManager.AddNamespace("w", "http://schemas.openxmlformats.org/wordprocessingml/2006/main")
$nsManager.AddNamespace("r", "http://schemas.openxmlformats.org/officeDocument/2006/relationships")
$nsManager.AddNamespace("a", "http://schemas.openxmlformats.org/drawingml/2006/main")

$paragraphs = $docXml.SelectNodes("//w:p", $nsManager)
$output = @()
foreach ($p in $paragraphs) {
    $text = $p.InnerText
    $blips = $p.SelectNodes(".//a:blip/@r:embed", $nsManager)
    $imgList = @()
    foreach ($blip in $blips) {
        $rId = $blip.Value
        if ($rels.ContainsKey($rId)) {
            $imgList += $rels[$rId]
        }
    }
    if ($text.Trim() -ne "" -or $imgList.Count -gt 0) {
        $line = "--- PARAGRAPH ---`n"
        if ($text.Trim() -ne "") { $line += "Text: $text`n" }
        if ($imgList.Count -gt 0) { $line += "Images: $($imgList -join ', ')`n" }
        $output += $line
    }
}
$output | Out-File -Encoding utf8 "kf3-doc-extract.txt"
