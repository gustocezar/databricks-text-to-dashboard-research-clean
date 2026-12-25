# Spark local que responde às consultas do Databricks simulado, com os dados fictícios. Uso: python spark.py <plano.json> <carga.json> <porta> <pasta temporária>
import datetime,decimal,json,sys
from http.server import BaseHTTPRequestHandler,HTTPServer
from pyspark.sql import SparkSession
plano=json.load(open(sys.argv[1])); carga=json.load(open(sys.argv[2])); pasta=sys.argv[4]
s=(SparkSession.builder.master("local[3]").config("spark.ui.enabled","false").config("spark.sql.shuffle.partitions","1").config("spark.sql.ansi.enabled","true")
 .config("spark.sql.warehouse.dir",pasta+"/wh").config("spark.sql.session.timeZone","UTC").getOrCreate())
s.sparkContext.setLogLevel("OFF")
cat=lambda q:q.replace("`loja_ficticia`.","`spark_catalog`.").replace("loja_ficticia.","spark_catalog.")
s.sql("create schema vendas"); s.sql("create schema power_bi")
for q in carga: s.sql(cat(q)+(" USING parquet" if q.startswith("CREATE TABLE") else ""))
# As visões existem aqui sem as regras de acesso: o grupo da conta é assunto do Databricks de verdade.
s.sql("create function power_bi.membro(g string) returns boolean return true")
for v in plano["baseViews"]: s.sql(cat(v["sql"]).replace("is_account_group_member(","spark_catalog.power_bi.membro("))
for v in plano["metricViews"]: s.sql(cat(v["openSparkSql"]))
def texto(v):
    if v is None: return None
    if isinstance(v,bool): return str(v).lower()
    if isinstance(v,decimal.Decimal): return format(v,"f")
    if isinstance(v,datetime.datetime): return v.strftime("%Y-%m-%dT%H:%M:%S.000Z")
    return repr(v) if isinstance(v,float) else str(v)
TIPOS={"bigint":"LONG","int":"INT","double":"DOUBLE","string":"STRING","date":"DATE","boolean":"BOOLEAN","timestamp":"TIMESTAMP"}
class H(BaseHTTPRequestHandler):
    def log_message(self,*a): pass
    def do_POST(self):
        q=self.rfile.read(int(self.headers["Content-Length"])).decode()
        try:
            d=s.sql(cat(q)); r=dict(colunas=[dict(name=f.name,type_name="DECIMAL" if f.dataType.simpleString().startswith("decimal") else TIPOS.get(f.dataType.simpleString(),"STRING")) for f in d.schema.fields],linhas=[[texto(x) for x in l] for l in d.collect()])
        except Exception as e: r=dict(erro=str(e).split("\n")[0][:400])
        b=json.dumps(r).encode(); self.send_response(200); self.send_header("Content-Length",str(len(b))); self.end_headers(); self.wfile.write(b)
print("pronto",flush=True); HTTPServer(("127.0.0.1",int(sys.argv[3])),H).serve_forever()
