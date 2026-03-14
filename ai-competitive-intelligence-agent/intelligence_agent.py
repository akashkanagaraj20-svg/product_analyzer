import pandas as pd
from datetime import datetime

class CompetitiveIntelligenceAgent:
    def __init__(self, sentiment_results, topic_results, pricing_data):
        self.sentiment = sentiment_results
        self.topics = topic_results
        self.pricing = pricing_data

    def detect_signals(self):
        signals = []
        
        # Calculate sentiment split
        total_reviews = sum(self.sentiment.values())
        if total_reviews == 0:
            return signals

        negative_pct = (self.sentiment.get('negative', 0) / total_reviews) * 100
        positive_pct = (self.sentiment.get('positive', 0) / total_reviews) * 100

        # Checking Pricing Trends
        try:
            # Simple heuristic: last 10 days vs prior days
            recent_prices = self.pricing.tail(10)['competitor_price'].mean()
            prior_prices = self.pricing.iloc[:-10]['competitor_price'].mean()
            
            price_drop_pct = ((prior_prices - recent_prices) / prior_prices) * 100
            
            # Complex Signal Detection
            if negative_pct > 20 and price_drop_pct > 10:
                signals.append({
                    "type": "Critical Threat",
                    "title": "Competitor capitalization on complaints",
                    "description": f"Negative sentiment is high ({negative_pct:.1f}%) and competitors dropped prices by {price_drop_pct:.1f}%. They are targeting your vulnerable customers."
                })
            
            elif positive_pct > 40 and (recent_prices > prior_prices):
                signals.append({
                    "type": "Opportunity",
                    "title": "Room for premium pricing",
                    "description": f"Brand love is high ({positive_pct:.1f}% positive) and competitors are raising prices. Safe to test an upscale margin move."
                })
                
        except Exception as e:
            pass
            
        return signals

    def generate_recommendations(self, signals):
        # We use a mock LLM template engine to combine the analytics
        
        prompt = """
        Analysis Context:
        - Top Issues: {topics}
        - Signals Detected: {signals}
        
        Synthesizing strategic recommendations...
        """
        
        top_issues = [f"{k} ({v} mentions)" for k, v in sorted(self.topics.items(), key=lambda item: item[1], reverse=True)[:2]]
        
        sig_texts = [s['title'] for s in signals]
        
        recommendations = []
        
        if "Competitor capitalization on complaints" in sig_texts:
            focus_issue = top_issues[0] if top_issues else "product quality"
            recommendations.append(f"**Immediate Action Required**: Do not compete on price! A recent price drop from rivals combined with high user complaints signals a targeted attack. Focus immediately on fixing the root cause: **{focus_issue}**.")
            
        elif "Room for premium pricing" in sig_texts:
            recommendations.append("**Pricing Opportunity**: Consider raising your MSRP strictly on upcoming variant models. Positive sentiment and market trends support heavier margins.")
        else:
            recommendations.append("**Maintain Course**: Monitor competitors closely and address minor product feedback.")
            
        return recommendations
