# SignSetu - Windows PowerShell Commands

## Setup Backend

### 1. Create and activate virtual environment
```powershell
# In root directory
cd backend
python -m venv venv
.\venv\Scripts\Activate.ps1
```

### 2. Install Python dependencies
```powershell
pip install -r requirements.txt
```

### 3. Environment Variables (Optional but recommended)
```powershell
$env:SECRET_KEY="your-secret-key-here"
$env:WRITE_TOKEN="your-write-token"
$env:EXPORT_TOKEN="your-export-token"
$env:DEBUG="True" # Set to False for production
```

### 4. Run database migrations
```powershell
.\venv\Scripts\python.exe manage.py migrate
```

### 5. Run Django development server
```powershell
.\venv\Scripts\python.exe manage.py runserver
# Server: http://127.0.0.1:8000
```

## Setup Frontend

### 6. Install dependencies
```powershell
cd frontend
npm install
```

### 7. Run Vite dev server (in a NEW PowerShell window)
```powershell
cd frontend
npm run dev
# Vite: http://localhost:5173
```

## API Testing with curl

### Create a session
```powershell
# Replace X-Write-Token if you set WRITE_TOKEN in environment
curl -X POST http://localhost:8000/api/sessions/ `
  -H "Content-Type: application/json" `
  -H "X-Write-Token: your-write-token"
```

### Collect a single sample
```powershell
# Generate 131 float features (example list)
$features = "[" + ((1..131 | ForEach-Object { "0.5" }) -join ",") + "]"
curl -X POST http://localhost:8000/api/samples/ `
  -H "Content-Type: application/json" `
  -H "X-Write-Token: your-write-token" `
  -d "{\"label\":\"A\",\"session_name\":\"test_s1\",\"n_hands\":1,\"features\":$features,\"source\":\"browser\"}"
```

### Collect samples in bulk (Atomic, max 500)
```powershell
$f = "[" + ((1..131 | ForEach-Object { "0.1" }) -join ",") + "]"
$data = "[{\"label\":\"A\",\"session_name\":\"b1\",\"n_hands\":1,\"features\":$f},{\"label\":\"B\",\"session_name\":\"b1\",\"n_hands\":1,\"features\":$f}]"
curl -X POST http://localhost:8000/api/samples/ `
  -H "Content-Type: application/json" `
  -H "X-Write-Token: your-write-token" `
  -d $data
```

### Get stats
```powershell
curl -X GET http://localhost:8000/api/stats/ `
  -H "Accept: application/json"
```

### Export samples as CSV
```powershell
# If DEBUG=False, requires X-Export-Token header
curl -X GET http://localhost:8000/api/samples/export/ `
  -H "X-Export-Token: your-export-token" `
  -H "Accept: text/csv"
```

## Important Notes

- **CORS**: Django is configured with `CORS_ALLOWED_ORIGINS=http://localhost:5173,http://127.0.0.1:5173`
- **Security**: `WRITE_TOKEN` and `EXPORT_TOKEN` protect write/export operations.
- **Bulk Upload**: Atomic transactions ensure either all samples are saved or none. Limit: 500 samples.
- **Frontend Wiring**: The `DashboardPage` automatically pulls from the Backend API stats if available, otherwise falls back to `metrics.json` in public/reports.
