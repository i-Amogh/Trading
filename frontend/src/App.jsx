import React, { useState } from 'react';
import axios from 'axios';
import { LineChart, Line, XAxis, YAxis, CartesianGrid, Tooltip, Legend, ResponsiveContainer, ReferenceLine } from 'recharts';

function App() {
  const [formData, setFormData] = useState({
    ticker_y: 'GLD',
    ticker_x: 'GDX',
    start_date: '2018-01-01',
    end_date: '2023-01-01',
    window: 30,
    entry_z: 2.0,
    exit_z: 0.0
  });

  const [results, setResults] = useState(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);

  const handleChange = (e) => {
    setFormData({ ...formData, [e.target.name]: e.target.value });
  };

  const runBacktest = async (e) => {
    e.preventDefault();
    setLoading(true);
    setError(null);
    try {
      // Connects to your local FastAPI server
      const response = await axios.post('http://localhost:8000/api/v1/backtest', formData);
      setResults(response.data);
    } catch (err) {
      setError(err.response?.data?.detail || "An error occurred connecting to the engine.");
    }
    setLoading(false);
  };

  return (
    <div className="min-h-screen p-8 font-sans text-gray-800">
      <div className="max-w-7xl mx-auto space-y-8">
        
        {/* Header */}
        <header>
          <h1 className="text-3xl font-bold text-gray-900">Statistical Arbitrage Engine</h1>
          <p className="text-gray-500">Vectorized Pairs Trading Backtester (Engle-Granger Method)</p>
        </header>

        <div className="grid grid-cols-1 lg:grid-cols-4 gap-8">
          
          {/* Sidebar Controls */}
          <div className="bg-white p-6 rounded-lg shadow-sm border border-gray-200 col-span-1 h-fit">
            <h2 className="text-lg font-semibold mb-4">Parameters</h2>
            <form onSubmit={runBacktest} className="space-y-4">
              <div>
                <label className="block text-sm font-medium">Asset Y (Dependent)</label>
                <input type="text" name="ticker_y" value={formData.ticker_y} onChange={handleChange} className="mt-1 w-full p-2 border rounded" />
              </div>
              <div>
                <label className="block text-sm font-medium">Asset X (Independent)</label>
                <input type="text" name="ticker_x" value={formData.ticker_x} onChange={handleChange} className="mt-1 w-full p-2 border rounded" />
              </div>
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="block text-sm font-medium">Start Date</label>
                  <input type="date" name="start_date" value={formData.start_date} onChange={handleChange} className="mt-1 w-full p-2 border rounded" />
                </div>
                <div>
                  <label className="block text-sm font-medium">End Date</label>
                  <input type="date" name="end_date" value={formData.end_date} onChange={handleChange} className="mt-1 w-full p-2 border rounded" />
                </div>
              </div>
              <div>
                <label className="block text-sm font-medium">Rolling Window: {formData.window}</label>
                <input type="range" name="window" min="10" max="90" value={formData.window} onChange={handleChange} className="w-full" />
              </div>
              <div>
                <label className="block text-sm font-medium">Entry Z-Score: {formData.entry_z}</label>
                <input type="range" name="entry_z" min="1.0" max="4.0" step="0.1" value={formData.entry_z} onChange={handleChange} className="w-full" />
              </div>

              <div>
                <label className="block text-sm font-medium mb-1">Exit Z-Score (Mean Reversion): {formData.exit_z}</label>
                <input type="range" name="exit_z" min="0.0" max="1.5" step="0.1" value={formData.exit_z} onChange={handleChange} className="w-full" />
              </div>

              <button type="submit" disabled={loading} className="w-full bg-blue-600 text-white font-semibold py-2 rounded hover:bg-blue-700 disabled:opacity-50">
                {loading ? 'Running Math...' : 'Run Backtest'}
              </button>
            </form>
            {error && <div className="mt-4 text-red-600 text-sm">{error}</div>}
          </div>

          {/* Main Dashboard Area */}
          <div className="col-span-1 lg:col-span-3 space-y-8">
            
            {/* Metrics Cards */}
            {results && (
              <div className="grid grid-cols-3 gap-4">
                <div className="bg-white p-4 rounded-lg shadow-sm border border-gray-200">
                  <div className="text-sm text-gray-500">Cointegration P-Value</div>
                  <div className={`text-2xl font-bold ${results.metrics.is_cointegrated ? 'text-green-600' : 'text-red-600'}`}>
                    {results.metrics.cointegration_p_value}
                  </div>
                </div>
                <div className="bg-white p-4 rounded-lg shadow-sm border border-gray-200">
                  <div className="text-sm text-gray-500">Hedge Ratio (Beta)</div>
                  <div className="text-2xl font-bold">{results.metrics.hedge_ratio}</div>
                </div>
                <div className="bg-white p-4 rounded-lg shadow-sm border border-gray-200">
                  <div className="text-sm text-gray-500">Strategy Return</div>
                  <div className="text-2xl font-bold">{results.metrics.total_return_pct}%</div>
                </div>
              </div>
            )}

            {/* Charts */}
            {results && (
              <div className="space-y-6">
                
                {/* Z-Score Chart */}
                <div className="bg-white p-4 rounded-lg shadow-sm border border-gray-200">
                  <h3 className="text-lg font-semibold mb-4">Rolling Z-Score & Signals</h3>
                  <div className="h-64">
                    <ResponsiveContainer width="100%" height="100%">
                      <LineChart data={results.chart_data}>
                        <CartesianGrid strokeDasharray="3 3" vertical={false} />
                        <XAxis dataKey="date" minTickGap={50} />
                        <YAxis domain={[-4, 4]} />
                        <Tooltip />
                        <ReferenceLine y={formData.entry_z} stroke="red" strokeDasharray="3 3" />
                        <ReferenceLine y={-formData.entry_z} stroke="green" strokeDasharray="3 3" />
                        <ReferenceLine y={0} stroke="gray" />
                        <Line type="monotone" dataKey="z_score" stroke="#8b5cf6" dot={false} strokeWidth={2} />
                      </LineChart>
                    </ResponsiveContainer>
                  </div>
                </div>

                {/* Returns Chart */}
                <div className="bg-white p-4 rounded-lg shadow-sm border border-gray-200">
                  <h3 className="text-lg font-semibold mb-4">Cumulative Returns</h3>
                  <div className="h-64">
                    <ResponsiveContainer width="100%" height="100%">
                      <LineChart data={results.chart_data}>
                        <CartesianGrid strokeDasharray="3 3" vertical={false} />
                        <XAxis dataKey="date" minTickGap={50} />
                        <YAxis domain={['auto', 'auto']} />
                        <Tooltip />
                        <Line type="monotone" dataKey="cumulative_return" stroke="#0ea5e9" dot={false} strokeWidth={2} />
                      </LineChart>
                    </ResponsiveContainer>
                  </div>
                </div>

              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

export default App;