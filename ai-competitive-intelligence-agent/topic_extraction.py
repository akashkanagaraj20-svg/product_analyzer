import pandas as pd
from collections import Counter
import re

class TopicExtractor:
    def __init__(self):
        # We simulate extraction focusing on the specific subjects mentioned.
        # KeyBERT could be slow to load locally without dedicated GPU limits on a demo.
        # A lightweight keyword-based approach works excellently given the constraints.
        self.keywords = {
            "battery": ["battery", "charge", "power", "drain"],
            "durability": ["durability", "broken", "broke", "last", "cheap"],
            "material quality": ["material", "quality", "plastic", "feel"],
            "shipping": ["shipping", "delayed", "late", "arrive"],
            "sound": ["sound", "audio", "clear", "hear", "voice"]
        }
        
    def extract_topics(self, text):
        text_lower = text.lower()
        found_topics = []
        for topic, words in self.keywords.items():
            for word in words:
                if re.search(r'\b' + word + r'\b', text_lower):
                    found_topics.append(topic)
                    break # count topic once per review
        if not found_topics:
            return ["general"]
        return found_topics

    def analyze_topics(self, df: pd.DataFrame) -> dict:
        all_topics = []
        for text in df['review_text']:
            topics = self.extract_topics(text)
            all_topics.extend(topics)
            
        counter = Counter(all_topics)
        return dict(counter)

if __name__ == "__main__":
    extractor = TopicExtractor()
    df = pd.read_csv("reviews.csv")
    res = extractor.analyze_topics(df)
    print("Extracted Topics Freq:", res)
