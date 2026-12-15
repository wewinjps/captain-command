import io
import re

p = "legal/terms.html"
s = io.open(p, encoding="utf-8").read()

# 언어별 「금지 행위」 목록에 브라우저 작업 조항을 1줄씩 추가한다.
additions = {
    "ko": "    <li>브라우저 작업을 이용해 타인 계정을 조작하거나, 캡차·2차 인증을 우회하거나, 카드정보 입력·송금·결제를 자동화하는 행위. 이용자는 자신의 계정으로만 사용해야 하며, 대상 사이트의 이용약관을 지킬 책임이 있습니다.</li>\n",
    "en": "    <li>Using browser tasks to operate someone else's account, to bypass a captcha or two-factor check, or to automate card entry, payment or money transfer. You must use it only with your own accounts and remain responsible for following the terms of the sites you use.</li>\n",
    "ja": "    <li>ブラウザ作業を使って他人のアカウントを操作する行為、キャプチャや二段階認証を回避する行為、カード情報の入力・送金・決済を自動化する行為。ご自身のアカウントでのみ使用し、対象サイトの利用規約を守る責任は利用者にあります。</li>\n",
    "zh": "    <li>利用浏览器作业操作他人账号、绕过验证码或两步验证、或自动化输入卡号、付款与转账的行为。仅限使用本人账号，并须自行遵守目标网站的使用条款。</li>\n",
    "es": "    <li>Usar las tareas de navegador para operar la cuenta de otra persona, eludir un captcha o la verificación en dos pasos, o automatizar la introducción de datos de tarjeta, el pago o una transferencia. Solo debe usarse con sus propias cuentas y usted sigue siendo responsable de cumplir los términos de los sitios que utilice.</li>\n",
    "fr": "    <li>Utiliser les tâches de navigateur pour agir sur le compte d'autrui, contourner un captcha ou une vérification en deux étapes, ou automatiser la saisie de données de carte, le paiement ou un virement. L'usage est réservé à vos propres comptes et vous restez responsable du respect des conditions des sites utilisés.</li>\n",
    "de": "    <li>Browser-Aufgaben zu nutzen, um fremde Konten zu bedienen, ein Captcha oder eine Zwei-Faktor-Prüfung zu umgehen oder die Eingabe von Kartendaten, Zahlungen oder Überweisungen zu automatisieren. Die Nutzung ist nur mit eigenen Konten zulässig, und Sie bleiben für die Einhaltung der Bedingungen der verwendeten Websites verantwortlich.</li>\n",
}

# 섹션 6 제목 뒤 첫 <ul> 의 마지막 </ul> 직전에 넣는다.
count = 0
for lang, line in additions.items():
    start = s.find('<section data-lang="%s">' % lang)
    if start < 0:
        print("section not found:", lang)
        continue
    end = s.find("</section>", start)
    block = s[start:end]
    # 「금지 행위」 목록 = 6번 섹션의 ul
    m = re.search(r"(<h2>\s*6\.[^<]*</h2>\s*<ul>)(.*?)(</ul>)", block, re.S)
    if not m:
        print("list not found:", lang)
        continue
    new_block = block[:m.start(3)] + line + block[m.start(3):]
    s = s[:start] + new_block + s[end:]
    count += 1

io.open(p, "w", encoding="utf-8").write(s)
print("sections updated:", count)
