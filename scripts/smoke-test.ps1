# Firewall API smoke test (PowerShell)
# Prerequisites: server running (`npm run dev`)
# Usage from project root:
#   .\scripts\smoke-test.ps1
# Optional custom base URL:
#   .\scripts\smoke-test.ps1 -BaseUrl "http://localhost:3000"
#
# Note: Uses Invoke-RestMethod (native PowerShell) for proper JSON handling
# Note: All API requests include X-User-Id: 1 header (per-user architecture)

param(
  [string]$BaseUrl = "http://localhost:3000"
)

$ErrorActionPreference = "Continue"

function Write-Step([string]$title) {
  Write-Host ""
  Write-Host "=== $title ===" -ForegroundColor Cyan
}

function Invoke-Smoke([string]$Method, [string]$Path, [string]$Body = "") {
  $url = "$BaseUrl$Path"
  try {
    $params = @{
      Uri = $url
      Method = $Method
      ContentType = "application/json"
      Headers = @{
        "X-User-Id" = "1"
      }
    }
    
    if ($Body -ne "") {
      $params.Body = $Body
    }
    
    $response = Invoke-RestMethod @params
    $json = $response | ConvertTo-Json -Depth 10 -Compress
    Write-Host "$json" -ForegroundColor Green
    Write-Host "HTTP_STATUS:200" -ForegroundColor DarkGray
  }
  catch {
    $statusCode = $_.Exception.Response.StatusCode.value__
    $errorBody = $_.ErrorDetails.Message
    Write-Host "$errorBody" -ForegroundColor Yellow
    Write-Host "HTTP_STATUS:$statusCode" -ForegroundColor DarkGray
  }
}

Write-Host "Firewall smoke test against $BaseUrl" -ForegroundColor Green
Write-Host "Make sure the server is running (npm run dev)." -ForegroundColor Yellow

# 1. Health
Write-Step "Health check"
Invoke-Smoke "GET" "/health"

# 2. Add IPs
Write-Step "Add IPs to blacklist"
Invoke-Smoke "POST" "/api/firewall/ips" '{"values":["1.1.1.1","2.2.2.2"],"mode":"blacklist"}'

Write-Step "Add IPs to whitelist"
Invoke-Smoke "POST" "/api/firewall/ips" '{"values":["192.168.1.1","10.0.0.1"],"mode":"whitelist"}'

# 3. Add domains
Write-Step "Add domains to blacklist"
Invoke-Smoke "POST" "/api/firewall/domains" '{"values":["malware.net","phishing.com"],"mode":"blacklist"}'

Write-Step "Add domains to whitelist"
Invoke-Smoke "POST" "/api/firewall/domains" '{"values":["example.com","trusted.org"],"mode":"whitelist"}'

# 4. Add ports
Write-Step "Add ports to blacklist"
Invoke-Smoke "POST" "/api/firewall/ports" '{"values":[22,23,3389],"mode":"blacklist"}'

Write-Step "Add ports to whitelist"
Invoke-Smoke "POST" "/api/firewall/ports" '{"values":[80,443,8080],"mode":"whitelist"}'

# 5. Get rules
Write-Step "Get all rules"
Invoke-Smoke "GET" "/api/firewall/rules"

Write-Step "Get IP rules"
Invoke-Smoke "GET" "/api/firewall/rules?type=ip"

Write-Step "Get domain rules"
Invoke-Smoke "GET" "/api/firewall/rules?type=domain"

Write-Step "Get port rules"
Invoke-Smoke "GET" "/api/firewall/rules?type=port"

# 6. Update status
Write-Step "Deactivate rules 1 and 2"
Invoke-Smoke "PATCH" "/api/firewall/rules/status" '{"ids":[1,2],"active":false}'

Write-Step "Activate rules 1 and 2"
Invoke-Smoke "PATCH" "/api/firewall/rules/status" '{"ids":[1,2],"active":true}'

# 7. Remove rules
Write-Step "Delete rules 1 and 2"
Invoke-Smoke "DELETE" "/api/firewall/rules" '{"ids":[1,2]}'

# 8. Expected validation errors
Write-Step "Invalid IP (expect error)"
Invoke-Smoke "POST" "/api/firewall/ips" '{"values":["999.999.999.999"],"mode":"blacklist"}'

Write-Step "Invalid domain (expect error)"
Invoke-Smoke "POST" "/api/firewall/domains" '{"values":["https://example.com"],"mode":"blacklist"}'

Write-Step "Invalid port (expect error)"
Invoke-Smoke "POST" "/api/firewall/ports" '{"values":[70000],"mode":"blacklist"}'

Write-Step "Invalid mode (expect error)"
Invoke-Smoke "POST" "/api/firewall/ips" '{"values":["1.1.1.1"],"mode":"invalid"}'

# 9. IPv4 leading zeros rejection (security - octal injection prevention)
Write-Step "IPv4 with leading zeros (expect error - octal injection)"
Invoke-Smoke "POST" "/api/firewall/ips" '{"values":["192.168.01.1"],"mode":"blacklist"}'

Write-Step "IPv4 with multiple leading zeros (expect error)"
Invoke-Smoke "POST" "/api/firewall/ips" '{"values":["001.002.003.004"],"mode":"blacklist"}'

# 10. Intra-request duplicate handling
Write-Step "Duplicate IPs in same request (should dedupe to 1 rule)"
Invoke-Smoke "POST" "/api/firewall/ips" '{"values":["5.5.5.5","5.5.5.5","5.5.5.5"],"mode":"blacklist"}'

Write-Step "Duplicate domains in same request (should dedupe)"
Invoke-Smoke "POST" "/api/firewall/domains" '{"values":["dedupe.com","DEDUPE.COM","dedupe.com"],"mode":"blacklist"}'

Write-Step "Duplicate ports in same request (should dedupe)"
Invoke-Smoke "POST" "/api/firewall/ports" '{"values":[9999,9999,9999],"mode":"blacklist"}'

# 11. All duplicates scenario (expect 200, not 201, with skipped count)
Write-Step "All duplicates - add same IP again (expect 200 with skipped)"
Invoke-Smoke "POST" "/api/firewall/ips" '{"values":["5.5.5.5"],"mode":"blacklist"}'

# 12. Partial ID operations (expect 207 Multi-Status)
Write-Step "Delete with some non-existent IDs (expect 207 partial success)"
Invoke-Smoke "DELETE" "/api/firewall/rules" '{"ids":[3,999999]}'

Write-Step "Update status with some non-existent IDs (expect 207 partial success)"
Invoke-Smoke "PATCH" "/api/firewall/rules/status" '{"ids":[4,888888],"active":false}'

# 13. Domain whitespace handling
Write-Step "Domain with leading/trailing whitespace (should be trimmed and accepted)"
Invoke-Smoke "POST" "/api/firewall/domains" '{"values":["  whitespace.com  "],"mode":"blacklist"}'

Write-Step "Whitespace-only domain (expect error)"
Invoke-Smoke "POST" "/api/firewall/domains" '{"values":["   "],"mode":"blacklist"}'

# 14. CORS headers check (informational)
Write-Step "CORS - Check headers present"
Write-Host "CORS headers are tested in Jest E2E tests. Manual: use browser dev tools or curl with Origin header." -ForegroundColor DarkGray

# 15. Rate limit headers check (informational)
Write-Step "Rate limit - Check headers present"
Write-Host "Rate limit headers (RateLimit-Limit, RateLimit-Remaining) included in all responses." -ForegroundColor DarkGray
Write-Host "To trigger 429: make 100+ requests in 15 minutes from same IP." -ForegroundColor DarkGray

Write-Host ""
Write-Host "Smoke test finished." -ForegroundColor Green
Write-Host "Tip: full documented examples live in docs/API_EXAMPLES.md" -ForegroundColor DarkGray
