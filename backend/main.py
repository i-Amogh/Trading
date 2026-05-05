from fastapi import FastAPI, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel
import yfinance as yf
import pandas as pd
import numpy as np
import statsmodels.api as sm
from statsmodels.tsa.stattools import coint
import os

app = FastAPI(title="StatArb Backtesting API")

# 1. Define your allowed origins list
origins = [
    "http://localhost:5173",  # Vite local
    "http://localhost:3000",  # Alternative local port
]

# 2. Dynamically add your Vercel production frontend URL if it exists
production_frontend = os.getenv("FRONTEND_URL")
if production_frontend:
    origins.append(production_frontend)
    # Optional: If Vercel gives you a preview URL ending in .vercel.app, 
    # you can paste its exact string here too during testing.

app.add_middleware(
    CORSMiddleware,
    allow_origins=origins,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

class BacktestRequest(BaseModel):
    ticker_y: str = "GLD"
    ticker_x: str = "GDX"
    start_date: str = "2018-01-01"
    end_date: str = "2023-01-01"
    window: int = 30
    entry_z: float = 2.0
    exit_z: float = 0.0

@app.post("/api/v1/backtest")
async def run_backtest(params: BacktestRequest):
    try:
        # 1. Fetch Data
        # data = yf.download([params.ticker_y, params.ticker_x], start=params.start_date, end=params.end_date)['Adj Close']
        data = yf.download([params.ticker_y, params.ticker_x], start=params.start_date, end=params.end_date)['Close']
        data = data.dropna()
        
        if data.empty:
            raise HTTPException(status_code=400, detail="Data fetch failed. Check tickers or dates.")

        y = data[params.ticker_y]
        x = data[params.ticker_x]

        # 2. Cointegration Test
        coint_score, p_value, _ = coint(y, x)
        
        # 3. Calculate Hedge Ratio
        x_const = sm.add_constant(x)
        model = sm.OLS(y, x_const).fit()
        hedge_ratio = model.params.iloc[1]

        # 4. Z-Score Calculation
        spread = y - (hedge_ratio * x)
        rolling_mean = spread.rolling(window=params.window).mean()
        rolling_std = spread.rolling(window=params.window).std()
        z_score = (spread - rolling_mean) / rolling_std
        z_score = z_score.dropna()

        # 5. Signal Generation
        # signals = pd.DataFrame(index=z_score.index)
        # signals['z_score'] = z_score
        # signals['position'] = 0

        # signals.loc[signals['z_score'] < -params.entry_z, 'position'] = 1
        # signals.loc[signals['z_score'] > params.entry_z, 'position'] = -1
        # signals['position'] = signals['position'].replace(0, method='ffill')
        # signals['position'] = signals['position'].replace(0, np.nan).ffill().fillna(0)

        # signals.loc[(signals['z_score'].shift(1) > params.exit_z) & (signals['z_score'] <= params.exit_z), 'position'] = 0
        # signals.loc[(signals['z_score'].shift(1) < -params.exit_z) & (signals['z_score'] >= -params.exit_z), 'position'] = 0

        # 5. Signal Generation (FIXED STATE MACHINE)
        signals = pd.DataFrame(index=z_score.index)
        signals['z_score'] = z_score
        
        # Use a temporary 'target' column initialized with NaNs
        signals['target'] = np.nan
        
        # 1. Entry Triggers
        signals.loc[signals['z_score'] < -params.entry_z, 'target'] = 1   # Go Long
        signals.loc[signals['z_score'] > params.entry_z, 'target'] = -1  # Go Short
        
        # 2. Exit Trigger (Flatten)
        # Any time the Z-Score is inside our exit threshold, we want to be flat (0)
        signals.loc[signals['z_score'].abs() <= params.exit_z, 'target'] = 0
        
        # 3. State Management
        # Forward-fill holds the 1, -1, or 0 until a new trigger is hit
        signals['position'] = signals['target'].ffill().fillna(0)

        # 6. Returns Calculation
        # returns_y = y.pct_change().loc[signals.index]
        # returns_x = x.pct_change().loc[signals.index]
        # strategy_returns = signals['position'].shift(1) * (returns_y - hedge_ratio * returns_x)
        # cumulative_returns = (1 + strategy_returns.fillna(0)).cumprod()
        
        # 6. BRUTALLY REALISTIC RETURNS CALCULATION
        # A. Calculate full returns and volatility first to preserve data
        full_returns_y = y.pct_change()
        full_returns_x = x.pct_change()
        full_vol_y = full_returns_y.rolling(window=14).std()
        full_vol_x = full_returns_x.rolling(window=14).std()

        # B. ALIGN ALL DATA TO THE SIGNALS INDEX (Fixes the Array Length Error)
        idx = signals.index
        
        returns_y = full_returns_y.loc[idx]
        returns_x = full_returns_x.loc[idx]
        
        slippage_y = full_vol_y.loc[idx] * 0.10
        slippage_x = full_vol_x.loc[idx] * 0.10
        
        comm_yield_y = 0.005 / y.loc[idx]
        comm_yield_x = 0.005 / x.loc[idx]

        # C. Calculate Frictions
        daily_borrow_rate = 0.015 / 252
        turnover = abs(signals['position'].diff()).fillna(0)
        
        trade_frictions = turnover * (slippage_y + slippage_x + comm_yield_y + comm_yield_x)
        holding_costs = abs(signals['position']) * daily_borrow_rate

        # D. Net Strategy Returns
        gross_strategy_returns = signals['position'].shift(1) * (returns_y - hedge_ratio * returns_x)
        
        # Subtract frictions (using fillna to prevent NaN propagation on the first day)
        net_strategy_returns = gross_strategy_returns - trade_frictions.shift(1).fillna(0) - holding_costs.shift(1).fillna(0)
        
        cumulative_returns = (1 + net_strategy_returns.fillna(0)).cumprod()

        # 7. Format Output for Charting
        time_series = pd.DataFrame({
            'date': cumulative_returns.index.strftime('%Y-%m-%d'),
            'z_score': signals['z_score'].round(4).values,
            'cumulative_return': cumulative_returns.round(4).values
        }).to_dict(orient='records')

        return {
            "metrics": {
                "cointegration_p_value": round(float(p_value), 4),
                "is_cointegrated": bool(p_value < 0.05),
                "hedge_ratio": round(float(hedge_ratio), 4),
                "total_return_pct": round(float((cumulative_returns.iloc[-1] - 1) * 100), 2)
            },
            "chart_data": time_series
        }

    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))