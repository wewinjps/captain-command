"""개인정보처리방침에 「브라우저 작업」 처리 항목을 7개 언어로 추가한다.

· 1. 처리하는 정보 → 로그인 정보(1회용) 항목
· 3. 제3자 제공·국외 이전 → 실행 서버 행
· 4. 보유 기간 → 스크린샷 60분·로그인 즉시 파기 문장
"""
import io
import re

P = "legal/privacy.html"

DATA = {
    "ko": {
        "item": "<li><strong>브라우저 작업에서 입력한 로그인 정보</strong> — 이용자가 ‘내 로그인이 필요해요’를 선택한 경우에만, 그 실행 1건을 위해 아이디·비밀번호가 암호화된 연결로 실행 서버에 전달됩니다. 서버는 메모리에서만 사용하고 작업이 끝나면 즉시 파기하며, 로그·파일·결과에 남기지 않습니다.</li>",
        "row": "<tr><td>브라우저 실행 서버(Render — captain-browser)</td><td>브라우저 작업 실행</td><td>대상 사이트 주소, 목표 문장, 실행 단계, (선택 시) 그 사이트의 로그인 정보</td></tr>",
        "ret": " 브라우저 작업의 스크린샷과 수집 결과는 실행 서버의 메모리·임시 디스크에 60분간만 보관한 뒤 파기하며, 로그인 정보는 작업이 끝나는 즉시 파기합니다.",
    },
    "en": {
        "item": "<li><strong>Login details entered for a browser task</strong> — only when you tick “This site needs my login”, the ID and password for that single run are sent over an encrypted connection to the browser worker. The worker uses them in memory only, deletes them as soon as the run ends, and never writes them to logs, files or results.</li>",
        "row": "<tr><td>Browser worker (Render — captain-browser)</td><td>Running browser tasks</td><td>Target URL, goal, steps and, if you provide it, the login for that site</td></tr>",
        "ret": " Browser-task screenshots and collected results stay on the worker's memory or temporary disk for 60 minutes and are then deleted; login details are deleted as soon as the run ends.",
    },
    "ja": {
        "item": "<li><strong>ブラウザ作業で入力したログイン情報</strong> — 「このサイトは自分のログインが必要」を選んだ場合に限り、その1回の実行のためにIDとパスワードが暗号化された接続で実行サーバーに送られます。サーバーはメモリ上でのみ使用し、作業が終わると直ちに破棄し、ログ・ファイル・結果には残しません。</li>",
        "row": "<tr><td>ブラウザ実行サーバー（Render — captain-browser）</td><td>ブラウザ作業の実行</td><td>対象サイトのURL、目標文、実行手順、（選択時）そのサイトのログイン情報</td></tr>",
        "ret": " ブラウザ作業のスクリーンショットと収集結果は実行サーバーのメモリ・一時ディスクに60分だけ保管して破棄し、ログイン情報は作業終了と同時に破棄します。",
    },
    "zh": {
        "item": "<li><strong>浏览器作业中输入的登录信息</strong> — 仅在您勾选“此网站需要我的登录”时，为完成该次运行，账号与密码会通过加密连接发送至执行服务器。服务器仅在内存中使用，作业结束后立即销毁，不写入日志、文件或结果。</li>",
        "row": "<tr><td>浏览器执行服务器（Render — captain-browser）</td><td>执行浏览器作业</td><td>目标网址、目标说明、执行步骤、（如提供）该网站的登录信息</td></tr>",
        "ret": " 浏览器作业的截图与收集结果仅在执行服务器的内存或临时磁盘保存60分钟后销毁，登录信息在作业结束时立即销毁。",
    },
    "es": {
        "item": "<li><strong>Datos de acceso introducidos para una tarea de navegador</strong> — solo si marca «Este sitio necesita mi inicio de sesión», el usuario y la contraseña de esa única ejecución se envían por conexión cifrada al ejecutor. El ejecutor los usa solo en memoria, los elimina en cuanto termina la ejecución y nunca los escribe en registros, archivos ni resultados.</li>",
        "row": "<tr><td>Ejecutor de navegador (Render — captain-browser)</td><td>Ejecutar tareas de navegador</td><td>URL de destino, objetivo, pasos y, si lo facilita, el acceso a ese sitio</td></tr>",
        "ret": " Las capturas y los resultados de las tareas de navegador se conservan en la memoria o el disco temporal del ejecutor durante 60 minutos y luego se eliminan; los datos de acceso se eliminan en cuanto termina la ejecución.",
    },
    "fr": {
        "item": "<li><strong>Identifiants saisis pour une tâche de navigateur</strong> — uniquement si vous cochez « Ce site nécessite mon identifiant », l'identifiant et le mot de passe de cette exécution sont envoyés par connexion chiffrée à l'exécuteur. Il les utilise en mémoire seulement, les efface dès la fin de l'exécution et ne les écrit jamais dans les journaux, fichiers ou résultats.</li>",
        "row": "<tr><td>Exécuteur de navigateur (Render — captain-browser)</td><td>Exécution des tâches de navigateur</td><td>URL cible, objectif, étapes et, si vous le fournissez, l'accès à ce site</td></tr>",
        "ret": " Les captures et résultats des tâches de navigateur sont conservés en mémoire ou sur disque temporaire de l'exécuteur pendant 60 minutes, puis effacés ; les identifiants sont effacés dès la fin de l'exécution.",
    },
    "de": {
        "item": "<li><strong>Für eine Browser-Aufgabe eingegebene Zugangsdaten</strong> — nur wenn Sie „Diese Website braucht mein Login“ anhaken, werden Benutzername und Passwort für diesen einen Lauf verschlüsselt an den Ausführer übertragen. Er nutzt sie ausschließlich im Arbeitsspeicher, löscht sie sofort nach Ende des Laufs und schreibt sie nie in Protokolle, Dateien oder Ergebnisse.</li>",
        "row": "<tr><td>Browser-Ausführer (Render — captain-browser)</td><td>Ausführung von Browser-Aufgaben</td><td>Ziel-URL, Ziel, Schritte und, falls angegeben, das Login dieser Website</td></tr>",
        "ret": " Screenshots und gesammelte Ergebnisse von Browser-Aufgaben werden 60 Minuten im Arbeitsspeicher oder auf der temporären Festplatte des Ausführers gehalten und danach gelöscht; Zugangsdaten werden sofort nach Ende des Laufs gelöscht.",
    },
}

s = io.open(P, encoding="utf-8").read()
done = []

for lang, d in DATA.items():
    start = s.find('<section data-lang="%s">' % lang)
    if start < 0:
        print("no section", lang)
        continue
    end = s.find("</section>", start)
    block = s[start:end]

    # 1) 처리하는 정보 목록 끝에 항목 추가
    m1 = re.search(r"(<h2>\s*1\.[^<]*</h2>\s*<ul>)(.*?)(</ul>)", block, re.S)
    if m1:
        block = block[:m1.start(3)] + "    " + d["item"] + "\n  " + block[m1.start(3):]

    # 2) 3번 섹션 표에 실행 서버 행 추가
    m3 = re.search(r"(<h2>\s*3\.[^<]*</h2>.*?)(</table>)", block, re.S)
    if m3:
        block = block[:m3.start(2)] + "    " + d["row"] + "\n  " + block[m3.start(2):]

    # 3) 4번 섹션 문단에 보유 기간 문장 추가
    m4 = re.search(r"(<h2>\s*4\.[^<]*</h2>\s*<p>)(.*?)(</p>)", block, re.S)
    if m4:
        block = block[:m4.start(3)] + d["ret"] + block[m4.start(3):]

    s = s[:start] + block + s[end:]
    done.append(lang)

io.open(P, "w", encoding="utf-8").write(s)
print("updated:", done)
