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
$nsManager.AddNamespace("v", "urn:schemas-microsoft-com:vml")
$nsManager.AddNamespace("o", "urn:schemas-microsoft-com:office:office")

$paragraphs = $docXml.SelectNodes("//w:p", $nsManager)
$i = 0
foreach ($p in $paragraphs) {
    $i++
    $text = $p.InnerText
    $blips = $p.SelectNodes(".//a:blip/@r:embed", $nsManager)
    $oleObjects = $p.SelectNodes(".//o:OLEObject/@r:id", $nsManager)
    
    $imgs = @()
    foreach ($b in $blips) { if ($rels.ContainsKey($b.Value)) { $imgs += $rels[$b.Value] } }
    
    $oles = @()
    foreach ($o in $oleObjects) { if ($rels.ContainsKey($o.Value)) { $oles += $rels[$o.Value] } }
    
    if ($text.Trim() -ne "" -or $imgs.Count -gt 0 -or $oles.Count -gt 0) {
        Write-Host "P#$i | Text: $text"
        if ($imgs.Count -gt 0) { Write-Host "     Images: $($imgs -join ', ')" }
        if ($oles.Count -gt 0) { Write-Host "     OLEs:   $($oles -join ', ')" }
    }
}
