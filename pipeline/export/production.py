import argparse
from pathlib import Path

from pipeline.sources.validator import (
    validate_source,
    SourceNotApprovedError,
)
from pipeline.export.build import build


def main():
    parser = argparse.ArgumentParser(
        description="VyukAnimeTube production builder"
    )

    parser.add_argument("source_id")
    parser.add_argument("input", type=Path)
    parser.add_argument("output", type=Path)

    args = parser.parse_args()

    try:
        validate_source(args.source_id)
    except SourceNotApprovedError as exc:
        parser.exit(1, f"BUILD BLOCKED: {exc}\n")

    build(args.input, args.output)


if __name__ == "__main__":
    main()
