# 미리보기(Claude 아티팩트)용 한 파일 만들기: CSS·JS를 안에 넣고 그림은 assets/ 그대로 쓴다.
import re, pathlib
root = pathlib.Path(__file__).parent
html = (root / 'index.html').read_text(encoding='utf-8')
body = html.split('<!-- APP:START -->')[1].split('<!-- APP:END -->')[0]
css = (root / 'style.css').read_text(encoding='utf-8')
js = (root / 'vendor' / 'qrcode.min.js').read_text(encoding='utf-8') + '\n' + (root / 'levels.js').read_text(encoding='utf-8') + '\n' + (root / 'app.js').read_text(encoding='utf-8')
out = f'''<title>화살표 길 찾기 코딩</title>
<meta name="claude:viewport-fit-sides" content="cover">
<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Jua&display=swap">
<style>
{css}
</style>
{body}
<script>
{js}
</script>
'''
(root / 'dist').mkdir(exist_ok=True)
(root / 'dist' / 'arrow-coding.html').write_text(out, encoding='utf-8')
print('ok', len(out))
