"""Matched comparison of diagnosis policies; image inspection and actuation are held constant."""
import asyncio, json, time, os, sys, copy
from pathlib import Path

if __name__ == "__main__" and not __package__:
    sys.path.insert(0, str(Path(__file__).resolve().parents[2] / "lab"))

from experiment import Experiment, CASES, NOMINAL, local_available, tools, cause
from moldcell_lab import health

ROOT=Path(__file__).parent
SPEC=json.loads((ROOT/'protocol.json').read_text())
class Matched(Experiment):
    async def shot(self):
        original=self.ai
        self.ai=False
        try:return await super().shot()
        finally:self.ai=original

    async def diagnose(self,row):
        before=time.perf_counter()
        try:return await super().diagnose(row)
        finally:row['decision_ms']=round(1000*(time.perf_counter()-before),2)

async def evaluate(output):
    assert local_available(), 'MOLDCELL_LOCAL_API and Qwen Code are required.'
    assert health()['tabs']==1, 'Use a dedicated batch server with a single 3D tab.'
    rows=[]
    for n,(sid,*values) in enumerate(SPEC['scenarios']):
        CASES[sid]=dict(zip(SPEC['variables'],values))
        for mode in (['local','rules'] if n%2 else ['rules','local']):
            async with tools() as call:await call('reset_cell')
            trial=Matched(mode)
            try:await trial.trial(sid,'agent',budget=SPEC['budget'])
            except Exception as exc: print(sid,mode,cause(exc)[:140],flush=True)
            record=trial.history[-1]
            record['parameters']=CASES[sid]
            record['status']=trial.message
            record['success']=bool(record['rows'] and record['rows'][-1]['bin']=='OK' and record['result']!='Run stopped')
            rows.append(record)
            print(sid,mode,record['result'],[r['code'] for r in record['rows']],record['seconds'],flush=True)
            output.with_suffix('.part').write_text(json.dumps(rows,ensure_ascii=False))
    output.with_suffix('.part').replace(output)
if __name__=='__main__':
    output=Path(sys.argv[1]) if len(sys.argv)>1 else ROOT/'replication.json'
    asyncio.run(evaluate(output))
