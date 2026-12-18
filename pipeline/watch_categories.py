"""Conservative genre suggestions for discovered YouTube anime uploads.

These are title-based hints for browsing, not authoritative metadata.
Unknown titles stay Unclassified until matched with trusted anime metadata.
"""
import re

CATEGORY_PATTERNS = {
    "Action": [
        r"\b(action|battle|fighting|assassin|martial arts|warrior|sword fight|tournament)\b",
        r"\b(naruto|dragon ball|saint seiya|bleach|jujutsu kaisen|demon slayer)\b",
    ],
    "Adventure": [
        r"\b(adventure|journey|quest|expedition|treasure|exploration|pirate)\b",
        r"\b(one piece|made in abyss|hunter x hunter)\b",
    ],
    "Comedy": [
        r"\b(comedy|comed(y|ic)|funny|gag|parody|sitcom)\b",
        r"\b(crayon shin|doraemon|spy x family)\b",
    ],
    "Drama": [r"\b(drama|tragedy|coming of age|family)\b"],
    "Fantasy": [
        r"\b(fantasy|magic|magical|wizard|witch|fairy|dragon|kingdom)\b",
        r"\b(frieren|sailor moon|cardcaptor sakura)\b",
    ],
    "Historical": [r"\b(historical|history|samurai|shogun|feudal|ancient japan)\b"],
    "Horror": [r"\b(horror|haunted|zombie|vampire|creepy|terror)\b"],
    "Mecha": [
        r"\b(mecha|mobile suit|gundam|giant robot|robot war|macross|mazinger)\b"
    ],
    "Mystery": [
        r"\b(mystery|detective|investigation|case files|crime|conan)\b",
    ],
    "Music": [r"\b(music|musician|idol|band|concert|singing|piano)\b"],
    "Psychological": [
        r"\b(psychological|mind game|mind games|manipulation|survival game)\b"
    ],
    "Romance": [r"\b(romance|romantic|love story|dating|恋)\b"],
    "Sci-Fi": [
        r"\b(sci[ -]?fi|science fiction|space|cyberpunk|time travel|android)\b",
        r"\b(steins gate|ghost in the shell|space brothers)\b",
    ],
    "School": [r"\b(school|high school|academy|classroom|student council)\b"],
    "Slice of Life": [
        r"\b(slice of life|everyday life|daily life|healing|iyashikei)\b"
    ],
    "Sports": [
        r"\b(sport|sports|football|soccer|basketball|volleyball|baseball|tennis)\b",
        r"\b(haikyu|haikyuu|blue lock|slam dunk|kuroko|captain tsubasa|beyblade)\b",
    ],
    "Supernatural": [
        r"\b(supernatural|spirit|spirits|ghost|demon|exorcist|youkai|yokai)\b"
    ],
    "Thriller": [r"\b(thriller|suspense|conspiracy|cat and mouse)\b"],
    "Isekai": [r"\b(isekai|reincarnat(ed|ion)|another world|other world)\b"],
}

_COMPILED = {
    category: tuple(re.compile(pattern, re.IGNORECASE) for pattern in patterns)
    for category, patterns in CATEGORY_PATTERNS.items()
}


def suggest_categories(title: str) -> list[str]:
    """Return conservative genre hints inferred from an upload title."""
    if not isinstance(title, str) or not title.strip():
        return []
    normalized = re.sub(r"[_–—-]+", " ", title)
    return [
        category
        for category, patterns in _COMPILED.items()
        if any(pattern.search(normalized) for pattern in patterns)
    ]


def add_category_suggestions(candidate: dict) -> dict:
    """Copy a candidate and attach explicitly non-authoritative genre hints."""
    result = dict(candidate)
    categories = suggest_categories(result.get("title", ""))
    result["categories"] = categories
    result["category_source"] = "title_keyword_suggestion" if categories else "unclassified"
    return result
