"""Small, deterministic text analysis for reputation items.

This is deliberately a lexicon-based first pass. It gives useful, explainable
signals without sending customer content to a third-party AI provider. A later
AI layer can refine these labels while keeping the original text and score.
"""

import re
from collections import Counter

WORD_RE = re.compile(r"[a-z][a-z'-]*")

POSITIVE = set(
    """
    amazing awesome best better brilliant clean comfortable delightful enjoy
    enjoyed excellent fantastic fast friendly glad good great happy helpful
    impressed improved love loved lovely nice perfect pleased polite positive
    recommend recommended reliable responsive satisfied satisfying smooth superb
    thankful thanks thrilled wonderful worth
    """.split()
)

NEGATIVE = set(
    """
    angry annoyed annoying awful bad broken careless complaint complaints
    confused confusing costly crashed damage damaged delay delayed difficult
    disappointed disappointing disappointment dishonest dreadful expensive fail
    failed failure frustrating furious horrible issue issues late lost messy
    mistake mistakes missing poor problem problems refund refused rude scam slow
    terrible unhappy unacceptable unreliable useless waste worst wrong
    """.split()
)

NEGATORS = {
    "not", "no", "never", "without", "hardly", "barely",
    "isn't", "wasn't", "aren't", "weren't", "didn't", "doesn't", "don't",
    "can't", "cannot", "couldn't", "won't", "wouldn't", "shouldn't", "ain't",
}

STOPWORDS = set(
    """
    about after again against also because been before being between could
    does doing done down during each from further have having here into just
    more most much must only other our ours over same should some such than
    that their theirs them then there these they this those through under
    until very were what when where which while with would your yours
    """.split()
)


def analyze_sentiment(text: str) -> tuple[str, float]:
    """Return a coarse label and an integer polarity score.

    A nearby negator flips a word's polarity (``not good`` is negative).
    Negation is counted over the preceding three words, which handles common
    phrases such as "I would not recommend" without pretending to be a full
    natural-language model.
    """
    tokens = WORD_RE.findall((text or "").lower())
    score = 0
    for index, token in enumerate(tokens):
        polarity = 1 if token in POSITIVE else -1 if token in NEGATIVE else 0
        if polarity == 0:
            continue
        if sum(word in NEGATORS for word in tokens[max(0, index - 3):index]) % 2:
            polarity = -polarity
        score += polarity
    label = "positive" if score > 0 else "negative" if score < 0 else "neutral"
    return label, float(score)


def extract_topics(text: str, limit: int = 3) -> list[str]:
    """Pick a few repeating or salient content words for filterable chips."""
    words = [
        word for word in WORD_RE.findall((text or "").lower())
        if len(word) >= 4
        and word not in STOPWORDS
        and word not in POSITIVE
        and word not in NEGATIVE
        and word not in NEGATORS
    ]
    return [word for word, _ in Counter(words).most_common(limit)]
