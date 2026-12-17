param(
  [Parameter(Mandatory=$true)][string]$Origen,
  [Parameter(Mandatory=$true)][string]$ClaveDocente
)
$ErrorActionPreference='Stop'
$Origen=$Origen.TrimEnd('/')
$login=@{correo='docente@espe.edu.ec';contrasena=$ClaveDocente} | ConvertTo-Json -Compress
Invoke-RestMethod -Method Post -Uri "$Origen/api/v1/auth/login" -ContentType 'application/json' -Body $login -SessionVariable sesion | Out-Null
$csrf=($sesion.Cookies.GetCookies($Origen) | Where-Object Name -eq 'cv_csrf').Value
$headers=@{'X-CSRF-Token'=$csrf;Origin=$Origen}
$catalogo=Invoke-RestMethod -Uri "$Origen/api/v1/quizzes?status=PUBLICADO" -WebSession $sesion
if ($catalogo.items | Where-Object title -eq 'Demostración: cinco tipos') { Write-Output 'El cuestionario de demostración ya está publicado.'; return }
$quiz=Invoke-RestMethod -Method Post -Uri "$Origen/api/v1/quizzes" -ContentType 'application/json' -Body '{"title":"Demostración: cinco tipos"}' -WebSession $sesion -Headers $headers
$questions=@(
 @{type='SINGLE_CHOICE';prompt='¿Cuál es la capital de Ecuador?';time_limit_seconds=30;data=@{options=@(@{id='a';text='Quito'},@{id='b';text='Lima'})};correct_answer=@{option_id='a'}},
 @{type='TRUE_FALSE';prompt='La Tierra gira alrededor del Sol.';time_limit_seconds=30;data=@{};correct_answer=@{value=$true}},
 @{type='MULTIPLE_CHOICE';prompt='Selecciona los números primos.';time_limit_seconds=30;data=@{options=@(@{id='a';text='2'},@{id='b';text='3'},@{id='c';text='4'})};correct_answer=@{option_ids=@('a','b')}},
 @{type='MATCHING';prompt='Relaciona cada país con su capital.';time_limit_seconds=30;data=@{left=@(@{id='l1';text='Ecuador'},@{id='l2';text='Perú'});right=@(@{id='r1';text='Quito'},@{id='r2';text='Lima'})};correct_answer=@{pairs=@(@{left_id='l1';right_id='r1'},@{left_id='l2';right_id='r2'})}},
 @{type='SHORT_ANSWER';prompt='¿Qué protocolo permite comunicación bidireccional en tiempo real?';time_limit_seconds=30;data=@{};correct_answer=@{accepted_answers=@('WebSocket','WebSockets')}}
)
$data=@{title='Demostración: cinco tipos';questions=$questions} | ConvertTo-Json -Depth 15 -Compress
Invoke-RestMethod -Method Put -Uri "$Origen/api/v1/quizzes/$($quiz.quiz_id)" -ContentType 'application/json; charset=utf-8' -Body ([Text.Encoding]::UTF8.GetBytes($data)) -WebSession $sesion -Headers $headers | Out-Null
Invoke-RestMethod -Method Post -Uri "$Origen/api/v1/quizzes/$($quiz.quiz_id)/publish" -WebSession $sesion -Headers $headers | Out-Null
Write-Output 'Cuestionario mixto publicado para la demostración.'
