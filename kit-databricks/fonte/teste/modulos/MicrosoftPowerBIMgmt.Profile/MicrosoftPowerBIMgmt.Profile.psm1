# Login de mentira para os testes.
function Connect-PowerBIServiceAccount { 'ok' }
function Get-PowerBIAccessToken { @{ Authorization = 'Bearer ficticio' } }
Export-ModuleMember -Function *
