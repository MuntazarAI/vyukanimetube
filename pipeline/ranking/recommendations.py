import argparse
import json
from collections import Counter, defaultdict
from pathlib import Path

from pipeline.recommendations.schema import RecommendationMention


def rank_recommendations(input_path: Path):
    groups = defaultdict(list)

    with input_path.open(encoding="utf-8") as file:
        for line in file:
            if line.strip():
                mention = RecommendationMention.model_validate_json(line)
                groups[mention.anime_id].append(mention)

    ranked = []

    for anime_id, mentions in groups.items():
        stances = Counter(m.stance for m in mentions)

        positive = stances["recommend"]
        negative = stances["not_recommend"]
        neutral = stances["neutral"]

        reasons = Counter(
            tag
            for mention in mentions
            if mention.stance == "recommend"
            for tag in set(mention.reason_tags)
        )

        score = positive - negative

        ranked.append({
            "anime_id": anime_id,
            "title": mentions[0].anime_title,
            "total_mentions": len(mentions),
            "positive": positive,
            "negative": negative,
            "neutral": neutral,
            "score": score,
            "reason_tags": dict(reasons.most_common()),
        })

    ranked.sort(
        key=lambda item: (
            -item["score"],
            -item["positive"],
            item["anime_id"],
        )
    )

    for position, item in enumerate(ranked, start=1):
        item["rank"] = position

    return ranked


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("input", type=Path)
    parser.add_argument("output", type=Path)
    args = parser.parse_args()

    ranked = rank_recommendations(args.input)

    args.output.parent.mkdir(parents=True, exist_ok=True)

    temporary = args.output.with_suffix(".tmp")
    temporary.write_text(
        json.dumps(ranked, indent=2, ensure_ascii=False),
        encoding="utf-8",
    )
    temporary.replace(args.output)

    print(f"Anime ranked: {len(ranked)}")

    for item in ranked:
        print(
            f'{item["rank"]}. {item["title"]} '
            f'| Score: {item["score"]}'
        )


if __name__ == "__main__":
    main()
