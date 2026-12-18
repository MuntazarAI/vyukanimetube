from pipeline.watch_categories import add_category_suggestions, suggest_categories


def test_suggests_multiple_genres_from_descriptive_title():
    assert suggest_categories("Fantasy Adventure: The Dragon Kingdom") == ["Adventure", "Fantasy"]


def test_recognizes_known_anime_title_hints():
    assert "Mecha" in suggest_categories("Mobile Suit Gundam: The Witch from Mercury")
    assert "Sports" in suggest_categories("Haikyu!! Episode 1")


def test_unknown_title_stays_unclassified():
    assert suggest_categories("A title with no genre clues") == []
    candidate = add_category_suggestions({"title": "A title with no genre clues"})
    assert candidate["categories"] == []
    assert candidate["category_source"] == "unclassified"


def test_category_suggestions_do_not_mutate_candidate():
    original = {"title": "Gundam: Mobile Suit"}
    enriched = add_category_suggestions(original)
    assert "categories" not in original
    assert enriched["category_source"] == "title_keyword_suggestion"
