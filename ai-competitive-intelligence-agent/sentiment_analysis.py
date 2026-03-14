import pandas as pd
from textblob import TextBlob

class SentimentAnalyzer:
    def __init__(self):
        pass

    def analyze_comment(self, text):
        # We use TextBlob as a lightweight fast replacement for VADER/Transformers to keep demo snappy.
        # It yields polarity between -1.0 and 1.0.
        blob = TextBlob(text)
        polarity = blob.sentiment.polarity
        
        if polarity > 0.1:
            return "positive"
        elif polarity < -0.1:
            return "negative"
        else:
            return "neutral"
            
    def process_reviews(self, df: pd.DataFrame) -> pd.DataFrame:
        df = df.copy()
        if 'review_text' not in df.columns:
            raise ValueError("Dataset does not contain 'review_text' column.")
            
        df['sentiment'] = df['review_text'].apply(self.analyze_comment)
        return df

if __name__ == "__main__":
    analyzer = SentimentAnalyzer()
    df = pd.read_csv("reviews.csv")
    df = analyzer.process_reviews(df)
    print(df.head())
