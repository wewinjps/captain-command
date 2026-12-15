import io

P = "/workspace/donjul-api/captain-browser/engine.py"
s = io.open(P, encoding="utf-8").read()

# 1) 화면 글자를 한 번만 읽어 캐시 (무료 플랜 0.1vCPU에서 inner_text 는 비싸다)
old_init = '''        self.shot_n = 0
        self.t0 = time.time()
        self.page = None'''
new_init = '''        self.shot_n = 0
        self.t0 = time.time()
        self.page = None
        self._body_text = None
        self._body_at = 0.0

    def body_text(self, fresh=False):
        """화면 글자(캐시). 같은 화면에서 여러 번 읽지 않는다 — 저사양에서 비싼 작업이다."""
        if fresh or self._body_text is None or (time.time() - self._body_at) > 5:
            try:
                self._body_text = self.page.inner_text("body") or ""
            except Exception:
                self._body_text = ""
            self._body_at = time.time()
        return self._body_text'''
assert old_init in s
s = s.replace(old_init, new_init, 1)

# 2) detect_block / assert_text / extract fallback / collect_page 가 캐시를 쓰게 한다
s = s.replace('''        try:
            text = (self.page.inner_text("body") or "")[:5000].lower()
            url = (self.page.url or "").lower()''',
'''        try:
            text = self.body_text()[:5000].lower()
            url = (self.page.url or "").lower()''')

s = s.replace('''                txt = step.get("text") or ""
                body = self.page.inner_text("body") or ""''',
'''                txt = step.get("text") or ""
                body = self.body_text()''')

s = s.replace('''                    val = (self.page.inner_text("body") or "")
                    self.log(i, "extract_fallback", sel, True, int((time.time() - t) * 1000),''',
'''                    val = self.body_text()
                    self.log(i, "extract_fallback", sel, True, int((time.time() - t) * 1000),''')

s = s.replace('''            text = re.sub(r"\\n{3,}", "\\n\\n", (p.inner_text("body") or "")).strip()''',
'''            text = re.sub(r"\\n{3,}", "\\n\\n", run.body_text(fresh=True)).strip()''')

# 3) 아주 긴 페이지는 전체 캡처가 너무 느리다 → 화면 높이가 크면 보이는 영역만 저장
s = s.replace('''                run.collect_page()
                run.shoot("마지막 화면", full_page=True)''',
'''                run.collect_page()
                try:
                    page_h = int(page.evaluate("document.body ? document.body.scrollHeight : 0") or 0)
                except Exception:
                    page_h = 0
                # 전체 캡처는 저사양에서 수십 초가 걸린다 — 3500px 넘는 문서는 보이는 화면만 저장
                run.shoot("마지막 화면", full_page=(0 < page_h <= 3500))''')

io.open(P, "w", encoding="utf-8").write(s)
print("engine patched:", "body_text" in s, "page_h" in s)
