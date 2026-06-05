$MaxPages = 8
$ProgressFile = "scraper_progress.txt"
$CurrentFile = "scraper_current.txt"
$LogFile = "scraper_batch.log"

$Categories = @(
    "smartphones",
    "laptops",
    "tablets",
    "smart-watches",
    "headphones-headsets",
    "skin-care",
    "hair-care",
    "makeup",
    "fragrances",
    "mens-grooming",
    "mens-clothing",
    "womens-clothing",
    "mens-shoes",
    "panjabi",
    "cookware",
    "home-decor",
    "furniture",
    "bedding",
    "snacks-beverages",
    "cooking-ingredients",
    "baby-clothing",
    "baby-gear",
    "diapers",
    "sports-fitness",
    "stationery",
    "books"
)

if (!(Test-Path $ProgressFile)) {
    New-Item -ItemType File -Path $ProgressFile | Out-Null
}

if (!(Test-Path $LogFile)) {
    New-Item -ItemType File -Path $LogFile | Out-Null
}

function Write-Log {
    param([string]$Message)

    $line = "$(Get-Date -Format 'yyyy-MM-dd HH:mm:ss')  $Message"
    Write-Host $line
    Add-Content -Path $LogFile -Value $line
}

$Completed = Get-Content $ProgressFile -ErrorAction SilentlyContinue

Write-Log "========================================"
Write-Log "Scraper batch started"
Write-Log "Progress file: $ProgressFile"
Write-Log "========================================"

foreach ($Category in $Categories) {
    if ($Completed -contains $Category) {
        Write-Log "Skipping already completed: $Category"
        continue
    }

    Set-Content -Path $CurrentFile -Value $Category

    Write-Log ""
    Write-Log "========================================"
    Write-Log "Starting category: $Category"
    Write-Log "========================================"

    py scraper.py --categories $Category --max-pages $MaxPages | Tee-Object -FilePath $LogFile -Append

    if ($LASTEXITCODE -eq 0) {
        Add-Content -Path $ProgressFile -Value $Category
        $Completed += $Category
        Write-Log "Completed: $Category"
    }
    else {
        Write-Log "FAILED at category: $Category"
        Write-Log "Exit code: $LASTEXITCODE"
        Write-Log "Rerun this script later. It will skip completed categories and resume from this one."
        exit $LASTEXITCODE
    }

    Start-Sleep -Seconds 3
}

if (Test-Path $CurrentFile) {
    Remove-Item $CurrentFile
}

Write-Log ""
Write-Log "========================================"
Write-Log "All categories completed"
Write-Log "========================================"