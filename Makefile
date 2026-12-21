.PHONY: pilot-check pilot-dry-run campaign-dry-run smoke-dry-run smoke-bootstrap-dry-run smoke-g01 smoke-g02-check smoke-g03-check whyloom-adapter-check

PYTHON ?= python

pilot-check:
	$(PYTHON) experimentos/graphify-vs-whyloom/scripts/validar.py
	$(PYTHON) experimentos/graphify-vs-whyloom/scripts/validar_schemas.py
	$(PYTHON) -m unittest discover -s experimentos/graphify-vs-whyloom/scripts -p 'test_*.py'

pilot-dry-run:
	$(PYTHON) experimentos/graphify-vs-whyloom/scripts/executar.py --dry-run --compact

campaign-dry-run:
	$(PYTHON) experimentos/graphify-vs-whyloom/scripts/campanha_dry_run.py --dry-run --compact

smoke-dry-run:
	$(PYTHON) experimentos/graphify-vs-whyloom/scripts/smoke_dry_run.py --dry-run --compact

smoke-bootstrap-dry-run:
	$(PYTHON) experimentos/graphify-vs-whyloom/scripts/bootstrap.py --dry-run

# Executa somente G01; não instala candidatos, não chama modelos e não limpa ambientes.
smoke-g01:
	$(PYTHON) experimentos/graphify-vs-whyloom/scripts/bootstrap.py --create-sandboxes

# Somente verifica G02; não instala, não gera grafos e não chama modelos.
smoke-g02-check:
	$(PYTHON) experimentos/graphify-vs-whyloom/scripts/verify_g02.py

# Somente verifica G03; não regenera grafos, não aceita memória e não chama modelos.
smoke-g03-check:
	$(PYTHON) experimentos/graphify-vs-whyloom/scripts/verify_g03.py

# Testa somente com runner e sandboxes sintéticos; não executa Whyloom ou modelos.
whyloom-adapter-check:
	$(PYTHON) -m unittest discover -s experimentos/graphify-vs-whyloom/scripts -p 'test_whyloom_adapter.py' -v
