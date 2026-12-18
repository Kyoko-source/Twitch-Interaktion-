"""The hats of the chickens. One drawing for everything: stream, shop in the panel below the stream, program.

Every drawing is 100 wide and 130 high. The head of the chicken is a circle around (50, 98) with the radius 22,
it looks to the right, and a hat sits on it at about y = 80.
The five secret ones never leave the server with name or drawing before somebody has found them.
Three belong to the trading cards: only a complete set brings them (twitch_bot_cards.py). The last one is the prize for
the fight against Huhnzilla (twitch_bot_zilla.py).
"""
from __future__ import annotations

PRICES = {"common": 150, "rare": 750, "epic": 2000, "legendary": 6000, "secret": 0, "card": 0, "trophy": 0}
RARITY = {"common": "Gewöhnlich", "rare": "Selten", "epic": "Episch", "legendary": "Legendär", "secret": "Geheim", "card": "Sammelhut", "trophy": "Trophäe"}

# id: name, rarity, drawing
_HATS: dict[str, tuple[str, str, str]] = {
    "wollmuetze": ("Wollmütze", "common", """<path d="M24 78C22 40 78 40 76 78Z" fill="#e0564f"/><path d="M36 52 40 74M50 47V74M64 52 60 74" fill="none" stroke="#b63a35" stroke-width="3"/>
<rect x="19" y="70" width="62" height="15" rx="7" fill="#fff1dc"/><circle cx="50" cy="40" r="11" fill="#fff1dc"/>"""),
    "basecap": ("Basecap", "common", """<path d="M66 76C80 70 98 76 99 86C88 82 76 82 64 84Z" fill="#1d4fa8"/><path d="M22 84C18 44 74 38 76 80C60 76 40 78 22 84Z" fill="#3477e6"/>
<path d="M48 47C42 58 42 68 45 78" fill="none" stroke="#1d4fa8" stroke-width="3"/><circle cx="49" cy="47" r="4" fill="#1d4fa8"/><path d="M62 58l3 6 6 1-4 5 1 6-6-3-6 3 1-6-4-5 6-1Z" fill="#fff" stroke="none"/>"""),
    "strohhut": ("Strohhut", "common", """<ellipse cx="50" cy="79" rx="47" ry="9" fill="#efc568"/><path d="M27 77C26 42 74 42 73 77C60 82 40 82 27 77Z" fill="#f7d98b"/>
<path d="M27 68C40 74 60 74 73 68V77C60 82 40 82 27 77Z" fill="#d9413b"/><path d="M34 56l8-4M46 50l9 1M58 54l8 5" fill="none" stroke="#c99a35" stroke-width="3"/>"""),
    "partyhut": ("Partyhut", "common", """<path d="M50 18 75 80C60 86 40 86 25 80Z" fill="#ff5fa8"/><path d="M42 38 60 43M36 54 67 60M30 68 72 75" fill="none" stroke="#ffe25f" stroke-width="6"/>
<path d="M50 4l3 8 9-2-6 7 6 7-9-2-3 8-3-8-9 2 6-7-6-7 9 2Z" fill="#5fd4ff" stroke-width="2.5"/>"""),
    "kochmuetze": ("Kochmütze", "common", """<path d="M27 66C8 60 10 34 30 36C32 18 66 16 70 35C90 32 94 58 74 66V82H27Z" fill="#fff"/><path d="M27 70C40 75 60 75 74 70V84C60 88 40 88 27 84Z" fill="#e8e8f2"/>
<path d="M40 52 42 66M58 52 57 66" fill="none" stroke="#b9b9cc" stroke-width="3"/>"""),
    "cowboyhut": ("Cowboyhut", "common", """<path d="M29 74C28 46 36 40 43 44C48 49 53 49 57 44C64 40 72 46 71 74Z" fill="#a8652f"/><path d="M2 66C14 72 24 74 50 74C76 74 86 72 98 66C92 86 70 88 50 88C30 88 8 86 2 66Z" fill="#8a4d20"/>
<path d="M29 67C42 72 58 72 71 67V75C58 78 42 78 29 75Z" fill="#3b2213"/><circle cx="50" cy="73" r="4" fill="#ffd23f" stroke-width="2"/>"""),
    "fischerhut": ("Fischerhut", "common", """<path d="M30 70 35 45C44 40 56 40 65 45L70 70Z" fill="#7bbf6a"/><path d="M30 66C42 71 58 71 70 66L88 86C66 92 34 92 12 86Z" fill="#5fa34e"/>
<path d="M44 53c5-6 12-5 15 0c-3 5-10 6-15 0l-5-4v8Z" fill="#ffd23f" stroke-width="2"/>"""),
    "baskenmuetze": ("Baskenmütze", "common", """<path d="M12 68C10 46 44 42 66 50C88 56 88 78 74 80C52 78 34 80 24 84C16 80 12 76 12 68Z" fill="#b3283f"/><path d="M46 46 44 34" fill="none" stroke-width="6"/>
<path d="M26 62C34 54 46 53 56 56" fill="none" stroke="#e0647a" stroke-width="4"/>"""),
    "piratenhut": ("Piratenhut", "rare", """<path d="M4 72C20 70 22 38 50 36C78 38 80 70 96 72C88 90 68 84 50 84C32 84 12 90 4 72Z" fill="#23232e"/><path d="M8 75C24 74 34 76 50 76C66 76 76 74 92 75" fill="none" stroke="#ffd23f" stroke-width="4"/>
<path d="M37 67 63 51M37 51 63 67" stroke="#fff" stroke-width="5"/><circle cx="50" cy="56" r="10" fill="#fff" stroke-width="2"/><path d="M46 65h8v5h-8Z" fill="#fff" stroke-width="2"/><circle cx="46" cy="56" r="2.8" fill="#23232e" stroke="none"/><circle cx="54" cy="56" r="2.8" fill="#23232e" stroke="none"/>"""),
    "zauberhut": ("Zauberhut", "rare", """<path d="M26 78C34 56 40 32 22 10C50 12 66 44 74 78Z" fill="#5b3fc4"/><ellipse cx="50" cy="80" rx="45" ry="8" fill="#4a30a6"/><path d="M29 69C42 74 60 74 72 69L74 78C60 82 40 82 26 78Z" fill="#ffd23f"/>
<path d="M46 34l2.500 5 5.500 1-4 4 1 5-5-2.500-5 2.500 1-5-4-4 5.500-1ZM58 54l2 4 4 .5-3 3 1 4-4-2-4 2 1-4-3-3 4-.5Z" fill="#ffe98a" stroke="none"/><circle cx="40" cy="58" r="3" fill="#ffe98a" stroke="none"/>"""),
    "wikingerhelm": ("Wikingerhelm", "rare", """<path d="M27 68C8 70 0 50 8 30C13 46 20 52 31 54Z" fill="#fff3d9"/><path d="M73 68C92 70 100 50 92 30C87 46 80 52 69 54Z" fill="#fff3d9"/>
<path d="M22 82C20 34 80 34 78 82Z" fill="#9aa4b5"/><path d="M45 42h10v40H45Z" fill="#c98a2d"/><path d="M19 74C40 79 60 79 81 74V85C60 90 40 90 19 85Z" fill="#c98a2d"/><g fill="#ffe08a" stroke="none"><circle cx="29" cy="81" r="3"/><circle cx="50" cy="83" r="3"/><circle cx="71" cy="81" r="3"/></g>"""),
    "weihnachtsmuetze": ("Weihnachtsmütze", "rare", """<path d="M25 76C24 40 62 22 84 46C92 54 93 66 91 74C84 62 78 60 75 76Z" fill="#d8232f"/><path d="M40 50C50 40 62 40 72 48" fill="none" stroke="#a3131d" stroke-width="3"/>
<rect x="18" y="69" width="64" height="16" rx="8" fill="#fff"/><circle cx="91" cy="78" r="9" fill="#fff"/>"""),
    "astronautenhelm": ("Astronautenhelm", "epic", """<circle cx="52" cy="92" r="35" fill="#9fdcff" fill-opacity=".3"/><path d="M52 57A35 35 0 0 0 24 113C14 100 10 72 30 58C40 50 62 50 72 60C66 57 58 57 52 57Z" fill="#eef1f8"/>
<circle cx="52" cy="92" r="35" fill="none" stroke="#eef1f8" stroke-width="5"/><path d="M62 66C72 70 78 78 80 88" fill="none" stroke="#fff" stroke-width="5" opacity=".9"/><path d="M24 118C40 130 64 130 80 118" fill="none" stroke="#eef1f8" stroke-width="9"/>
<path d="M26 56 20 36" fill="none" stroke="#8d95a8" stroke-width="4"/><circle cx="19" cy="32" r="6" fill="#ff4d4d"/>"""),
    "samuraihelm": ("Samuraihelm", "epic", """<path d="M24 74C4 80 4 100 8 108C18 104 24 98 30 88Z" fill="#8f1d24"/><path d="M11 92 26 84M9 100 24 92" fill="none" stroke="#ffd23f" stroke-width="3"/><path d="M22 80C20 38 80 38 78 80Z" fill="#23232e"/>
<path d="M50 48C26 46 14 28 14 8C24 28 36 34 50 36C64 34 76 28 86 8C86 28 74 46 50 48Z" fill="#ffd23f"/><circle cx="50" cy="44" r="9" fill="#d8232f"/><path d="M36 52 33 76M64 52 67 76" fill="none" stroke="#5a5a6e" stroke-width="3"/>
<path d="M18 74C40 80 62 80 92 78C88 88 70 86 50 87C36 88 26 88 18 84Z" fill="#8f1d24"/>"""),
    "phoenixkrone": ("Phönixkrone", "legendary", """<path d="M50 2C60 18 58 26 66 34C70 24 78 20 84 10C90 30 84 42 88 54C82 70 70 78 50 78C30 78 18 70 12 54C16 42 10 30 16 10C22 20 30 24 34 34C42 26 40 18 50 2Z" fill="#ff5a1f" stroke="#7a1500"/>
<path d="M50 24C56 36 58 42 64 50C70 46 74 42 77 36C80 54 72 74 50 76C28 74 20 54 23 36C26 42 30 46 36 50C42 42 44 36 50 24Z" fill="#ffc21f" stroke="none"/><path d="M18 64C28 72 40 74 50 74C60 74 72 72 82 64L78 86C60 92 40 92 22 86Z" fill="#ffe25f" stroke="#7a4a00"/>
<path d="M50 58l8 10-8 12-8-12Z" fill="#33e0ff" stroke="#0a5a78" stroke-width="3"/><circle cx="31" cy="78" r="4" fill="#ff3b6b" stroke="#7a4a00" stroke-width="2"/><circle cx="69" cy="78" r="4" fill="#ff3b6b" stroke="#7a4a00" stroke-width="2"/>"""),
    "toaster": ("Toaster", "secret", """<path d="M32 46V24C28 12 48 10 47 22V46ZM54 46V20C50 8 70 6 69 18V46Z" fill="#e8b36a" stroke="#8a5a20"/><rect x="18" y="42" width="64" height="42" rx="12" fill="#cfd6e2"/><path d="M28 52H72" stroke="#7d8798" stroke-width="4"/>
<path d="M82 54h10v9H82" fill="#3a3f4c"/><circle cx="38" cy="68" r="3.500" fill="#1c1410" stroke="none"/><circle cx="60" cy="68" r="3.500" fill="#1c1410" stroke="none"/><path d="M43 73C47 78 52 78 55 73" fill="none" stroke-width="3"/>"""),
    "oktopus": ("Oktopus", "secret", """<path d="M24 66C14 70 16 88 8 92C20 98 26 88 30 80M40 76C36 86 34 92 28 98M60 76C64 86 70 90 76 94M76 66C86 70 84 86 94 90C84 98 74 90 70 80" fill="none" stroke="#6d2a8f" stroke-width="13"/>
<path d="M24 66C14 70 16 88 8 92C20 98 26 88 30 80M40 76C36 86 34 92 28 98M60 76C64 86 70 90 76 94M76 66C86 70 84 86 94 90C84 98 74 90 70 80" fill="none" stroke="#b25fe0" stroke-width="7"/>
<path d="M20 70C12 20 88 20 80 70C70 86 30 86 20 70Z" fill="#b25fe0"/><circle cx="40" cy="56" r="9" fill="#fff"/><circle cx="62" cy="56" r="9" fill="#fff"/><circle cx="42" cy="57" r="4" fill="#1c1410" stroke="none"/><circle cx="64" cy="57" r="4" fill="#1c1410" stroke="none"/><path d="M46 71C50 75 54 75 57 71" fill="none" stroke-width="3"/>"""),
    "ufo": ("Mini-UFO", "secret", """<path d="M34 62 18 100H82L66 62Z" fill="#b8ff6a" fill-opacity=".4" stroke="none"/><path d="M30 44C30 14 70 14 70 44Z" fill="#9fe8ff" fill-opacity=".8"/><circle cx="50" cy="36" r="8" fill="#7ddc4a" stroke-width="2.500"/><circle cx="47" cy="35" r="2" fill="#111" stroke="none"/><circle cx="53" cy="35" r="2" fill="#111" stroke="none"/>
<path d="M4 54C20 36 80 36 96 54C80 72 20 72 4 54Z" fill="#8f9bb3"/><g fill="#ffe25f" stroke-width="2"><circle cx="24" cy="55" r="4.500"/><circle cx="50" cy="59" r="4.500"/><circle cx="76" cy="55" r="4.500"/></g>"""),
    "spiegelei": ("Spiegelei", "secret", """<path d="M8 74C2 58 22 60 28 50C36 36 60 40 68 50C78 58 98 56 94 72C92 84 80 78 74 88C68 98 60 84 48 84C36 84 34 96 26 90C20 86 12 86 8 74Z" fill="#fff"/><ellipse cx="50" cy="62" rx="19" ry="14" fill="#ffb41f" stroke="#c97a00"/><path d="M40 58C43 53 48 52 52 53" fill="none" stroke="#ffe9a8" stroke-width="4"/>"""),
    "gespenst": ("Gespenst", "secret", """<path d="M24 84C20 30 34 12 52 12C72 12 80 34 76 84L67 76 59 86 50 77 41 86 33 76Z" fill="#f4f6ff" fill-opacity=".94"/><ellipse cx="46" cy="40" rx="5" ry="8" fill="#1c1c2b" stroke="none"/><ellipse cx="64" cy="40" rx="5" ry="8" fill="#1c1c2b" stroke="none"/>
<ellipse cx="55" cy="58" rx="6" ry="8" fill="#1c1c2b" stroke="none"/><circle cx="37" cy="51" r="4" fill="#ffb3cf" stroke="none"/><circle cx="71" cy="51" r="4" fill="#ffb3cf" stroke="none"/>"""),
    "hutturm": ("Hutturm", "card", """<ellipse cx="50" cy="80" rx="44" ry="8" fill="#5b3fc4"/><path d="M27 79 30 58H70L73 79C60 84 40 84 27 79Z" fill="#7a5ae6"/><path d="M28 72C42 77 58 77 72 72L73 79C60 84 40 84 27 79Z" fill="#ffd23f"/>
<ellipse cx="53" cy="57" rx="33" ry="6.500" fill="#1d8f7a"/><path d="M36 56 39 38H68L70 56C60 60 46 60 36 56Z" fill="#2fc4a6"/><path d="M37 50C48 54 60 54 69 50L70 56C60 60 46 60 36 56Z" fill="#fff"/>
<ellipse cx="48" cy="37" rx="24" ry="5" fill="#b3283f"/><path d="M36 36 38 20H59L60 36C54 39 42 39 36 36Z" fill="#e0564f"/><path d="M37 31C44 34 54 34 60 31V36C54 39 42 39 36 36Z" fill="#23232e"/>
<path d="M49 1l3.500 6.500 7.500 1-5.500 5 1.500 7.500-7-3.500-7 3.500 1.500-7.500-5.500-5 7.500-1Z" fill="#ffe25f" stroke-width="2.500"/>"""),
    "goldnest": ("Goldenes Nest", "card", """<g fill="#ffd23f"><ellipse cx="33" cy="51" rx="11" ry="15" transform="rotate(-14 33 51)"/><ellipse cx="67" cy="51" rx="11" ry="15" transform="rotate(14 67 51)"/><ellipse cx="50" cy="44" rx="13" ry="18" fill="#ffe25f"/></g>
<path d="M45 34C42 38 41 43 42 47M29 43C27 47 27 50 28 53" fill="none" stroke="#fffbe0" stroke-width="4"/>
<path d="M10 60C22 68 78 68 90 60C92 78 74 87 50 87C26 87 8 78 10 60Z" fill="#b5732f"/><path d="M14 66C34 78 66 70 88 68M16 74C36 70 62 84 84 75M30 83C46 76 58 78 72 82M8 60 2 54M91 61 98 56M22 80 14 86M80 79 88 84" fill="none" stroke="#e8b25e" stroke-width="3.500"/>
<path d="M78 14l2.500 6 6 2.500-6 2.500-2.500 6-2.500-6-6-2.500 6-2.500ZM20 18l2 4.500 4.500 2-4.500 2-2 4.500-2-4.500-4.500-2 4.500-2Z" fill="#fffbe0" stroke="#b5862a" stroke-width="2"/>"""),
    "filmklappe": ("Filmklappe", "card", """<path d="M17 52H85V84C64 88 38 88 17 84Z" fill="#2b2b3a"/><path d="M17 52H85V63H17Z" fill="#fff"/><path d="M24 52 32 63H42L34 52ZM46 52 54 63H64L56 52ZM68 52 76 63H85V62L78 52Z" fill="#2b2b3a" stroke="none"/><path d="M17 52H85V63H17Z" fill="none"/>
<g transform="rotate(-19 19 49)"><path d="M17 38H85V49H17Z" fill="#fff"/><path d="M32 38 24 49H34L42 38ZM54 38 46 49H56L64 38ZM76 38 68 49H78L85 40V38Z" fill="#2b2b3a" stroke="none"/><path d="M17 38H85V49H17Z" fill="none"/></g><circle cx="22" cy="50" r="4" fill="#ffd23f" stroke-width="2.500"/>
<path d="M44 68 60 76 44 83Z" fill="#ff5fa8" stroke-width="3"/><path d="M24 71H36M24 79H36M67 71H79M67 79H79" fill="none" stroke="#8d95a8" stroke-width="3"/>"""),
    "huhnzilla": ("Huhnzilla", "trophy", """<path d="M27 46 12 30 33 33 34 12 50 28 66 12 66 33 88 30 73 46Z" fill="#b8ff4a"/><path d="M18 84C12 34 88 34 82 84C62 78 38 78 18 84Z" fill="#3f9b3a"/>
<path d="M18 84C38 78 62 78 82 84C82 90 80 93 78 94L70 86 62 93 54 85 46 93 38 86 30 94C22 92 18 90 18 84Z" fill="#fff"/><path d="M34 57 47 63M66 57 53 63" fill="none" stroke-width="5"/>
<circle cx="40" cy="66" r="6" fill="#ffe25f"/><circle cx="60" cy="66" r="6" fill="#ffe25f"/><circle cx="41" cy="66" r="2.500" fill="#d8232f" stroke="none"/><circle cx="59" cy="66" r="2.500" fill="#d8232f" stroke="none"/>"""),
}


def _svg(shapes: str) -> str:
    body = " ".join(shapes.split()).replace("> <", "><")
    return ('<svg xmlns="http://www.w3.org/2000/svg" width="100" height="130" viewBox="0 0 100 130">'
            f'<g stroke="#281609" stroke-width="4" stroke-linejoin="round" stroke-linecap="round">{body}</g></svg>')


HATS = {key: {"name": name, "rarity": rarity, "price": PRICES[rarity], "svg": _svg(shapes)} for key, (name, rarity, shapes) in _HATS.items()}
SHOP = [key for key, hat in HATS.items() if hat["price"]]
SECRET = [key for key, hat in HATS.items() if hat["rarity"] == "secret"]
