Python 3.11
Build: pip install -r requirements.txt
Start: uvicorn main:app --host 0.0.0.0 --port $PORT
Set PROXYAPI_KEY in hosting environment.
The knowledge.docx file must be included in the deployment. Do not publish private knowledge or secrets.
Use one worker; allow sufficient memory for the embedding model.
