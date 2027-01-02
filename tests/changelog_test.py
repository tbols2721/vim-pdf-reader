"""Canonical note, exact install ZIP and release metadata guards (no network)."""
import copy, hashlib, json, os, runpy, tempfile, unittest, warnings
from pathlib import Path
from zipfile import ZipFile, ZipInfo

ROOT=Path(__file__).resolve().parents[1]
C=runpy.run_path(str(ROOT/'scripts/changelog.py'))
CURRENT=C['current_version']()
DOC=C['load']()
ZIP=ROOT/'downloads/vim-pdf-reader.zip'
class Changelog(unittest.TestCase):
 def test_history_and_generated_exact_bytes(self):
  self.assertEqual(CURRENT,'1.1.2')
  self.assertEqual([r['version'] for r in DOC['releases']][:2],[CURRENT,'1.1.1'])
  self.assertEqual((ROOT/'CHANGELOG.md').read_bytes(),C['markdown'](DOC))
  self.assertEqual((ROOT/'whats-new.html').read_bytes(),C['page'](DOC))
  C['verify_zip'](ZIP,DOC,CURRENT)
  self.assertEqual((ROOT/'downloads/vim-pdf-reader.zip.sha256').read_text(),hashlib.sha256(ZIP.read_bytes()).hexdigest()+'  '+ZIP.name+'\n')
 def test_plain_text_negative(self):
  for value in ['https://example.com','HTTPS://EXAMPLE.COM','www.example.net','person@example.com','javascript:alert','mailto:person','mailto : person','ssh://host','example.xyz','@one','<b>','[click](x)','--','1. list','- item','+ item','bidi\u202e','line\u2028sep','a\x7f','x\x00']:
   with self.subTest(value=value):
    d=copy.deepcopy(DOC);d['releases'][0]['changes'][0]['text']=value
    with self.assertRaises(ValueError):C['validate'](d,CURRENT)
  good=copy.deepcopy(DOC);good['releases'][0]['changes'][0]['text']="What's new for page jumps & marks."
  C['validate'](good,CURRENT)
 def test_schema_and_version_parity(self):
  for value in [True,1.0,'1']:
   d=copy.deepcopy(DOC);d['schema']=value
   with self.assertRaises(ValueError):C['validate'](d,CURRENT)
  with self.assertRaises(ValueError):C['parse'](b'{"schema":1,"schema":2}')
  with self.assertRaises(ValueError):C['validate'](DOC,'1.1.3')
 def test_bad_archive_paths_and_attributes(self):
  for path in ['../escape','foo/../bad','/absolute','C:foo','foo\\bar','reader.html','READER.HTML','ghost.json','folder/','x\x00evil']:
   with self.subTest(path=path), tempfile.TemporaryDirectory() as d:
    p=Path(d)/'bad.zip';p.write_bytes(ZIP.read_bytes())
    # Append an unexpected/duplicate name to the known-good ZIP. ZipFile can
    # normalize NUL names, so the separate raw-byte fixture below tests NUL.
    i=ZipInfo(path);i.create_system=0
    with warnings.catch_warnings():
     warnings.simplefilter('ignore')
     with ZipFile(p,'a') as z:z.writestr(i,b'x')
    with self.assertRaises(ValueError):C['verify_zip'](p,DOC,CURRENT)
  with tempfile.TemporaryDirectory() as d:
   p=Path(d)/'bad.zip';raw=ZIP.read_bytes()
   # Same-length NUL substitution in the local and central directory names.
   p.write_bytes(raw.replace(b'whats-new.html',b'whats-new\x00html'))
   with self.assertRaises(ValueError):C['verify_zip'](p,DOC,CURRENT)
 def test_zip_structure_no_prefix_trailing_or_local_metadata(self):
  with tempfile.TemporaryDirectory() as d:
   p=Path(d)/'bad.zip';raw=ZIP.read_bytes()
   for variant in (b'prefix'+raw,raw+b'extra',raw[:6]+b'\x08\x00'+raw[8:]):
    p.write_bytes(variant)
    with self.assertRaises(ValueError):C['verify_zip'](p,DOC,CURRENT)
 def test_body_and_metadata_strict(self):
  digest=hashlib.sha256(ZIP.read_bytes()).hexdigest();notes=C['notes'](DOC,CURRENT,digest)
  good={'id':42,'name':'Vim PDF Reader '+CURRENT,'tag_name':'v'+CURRENT,'target_commitish':'a'*40,'draft':True,'prerelease':False,'body':notes.decode(),'assets':[{'id':i+1,'name':p.name,'size':p.stat().st_size,'digest':'sha256:'+hashlib.sha256(p.read_bytes()).hexdigest(),'state':'uploaded'} for i,p in enumerate([ZIP,Path(str(ZIP)+'.sha256')])]}
  expected={x['name']:(x['size'],x['digest']) for x in good['assets']}
  self.assertEqual(C['verify_release_metadata'](json.dumps(good).encode(),notes,CURRENT,'a'*40,True,expected,42),{ZIP.name:1,ZIP.name+'.sha256':2})
  for key,value in [('id',43),('id',42.0),('draft',False),('tag_name','v9.0.0'),('target_commitish','b'*40),('body','fake')]:
   changed=copy.deepcopy(good);changed[key]=value
   with self.assertRaises(ValueError):C['verify_release_metadata'](json.dumps(changed).encode(),notes,CURRENT,'a'*40,True,expected,42)
  changed=copy.deepcopy(good);changed['assets'][1]['id']=1
  with self.assertRaises(ValueError):C['verify_release_metadata'](json.dumps(changed).encode(),notes,CURRENT,'a'*40,True,expected,42)
if __name__=='__main__':unittest.main()
