import sqlite3, unittest, json
from pathlib import Path
MIGRATION = (Path(__file__).resolve().parents[1]/'migrations/20261201_breeding_balance.sql').read_text()
class PowerTests(unittest.TestCase):
    def setUp(self):
        self.db=sqlite3.connect(':memory:')
        self.db.executescript('''PRAGMA foreign_keys=ON;
        CREATE TABLE f_farms(user INTEGER PRIMARY KEY);
        CREATE TABLE f_strains(id TEXT PRIMARY KEY, genes TEXT);
        CREATE TABLE f_inv(user INTEGER,strain TEXT,count INTEGER,PRIMARY KEY(user,strain));
        CREATE TABLE f_chest(user INTEGER,strain TEXT,count INTEGER);
        CREATE TABLE f_plots(user INTEGER,crop TEXT);
        CREATE TABLE f_cratercrop(user INTEGER,crop TEXT);
        CREATE TABLE f_strain_origin(breeder INTEGER,strain TEXT);
        INSERT INTO f_farms VALUES (1),(2),(3),(4);
        ''')
        for id,dust,minutes,extra in [('weak',80,60,{}),('strong',600,30,{}),('myth',100000,5,{'myth':True}),('odd',100000,5,{'color':'anomaly'})]:
            self.db.execute('INSERT INTO f_strains VALUES (?,?)',(id,json.dumps(dict(dust=dust,minutes=minutes,**extra))))
    def power(self,user):
        row=self.db.execute('SELECT power FROM f_breeding_power WHERE user=?',(user,)).fetchone()
        return row[0] if row else None
    def test_history_and_chest_and_origins(self):
        self.db.executescript("INSERT INTO f_inv VALUES (1,'strong',0); INSERT INTO f_chest VALUES (2,'strong',1); INSERT INTO f_strain_origin VALUES (3,'strong'); INSERT INTO f_plots VALUES (4,'strong');")
        self.db.executescript(MIGRATION)
        self.assertEqual([self.power(i) for i in range(1,5)],[1200]*4)
    def test_high_water_cannot_be_lowered(self):
        self.db.executescript(MIGRATION)
        self.db.executescript("INSERT INTO f_inv VALUES (1,'weak',1); INSERT INTO f_inv VALUES (1,'strong',1);")
        self.assertEqual(self.power(1),1200)
        self.db.executescript("UPDATE f_inv SET count=0 WHERE strain='strong'; DELETE FROM f_inv WHERE strain='strong';")
        self.assertEqual(self.power(1),1200)
        self.db.executescript(MIGRATION)
        self.assertEqual(self.power(1),1200)
    def test_upsert_purchase_and_special_exclusion(self):
        self.db.executescript(MIGRATION)
        self.db.executescript("INSERT INTO f_inv VALUES (1,'strong',0); INSERT INTO f_inv VALUES (1,'myth',1); INSERT INTO f_inv VALUES (1,'odd',1);")
        self.assertIsNone(self.power(1))
        self.db.execute("INSERT INTO f_inv VALUES (1,'strong',1) ON CONFLICT(user,strain) DO UPDATE SET count=count+1")
        self.assertEqual(self.power(1),1200)
    def test_account_delete(self):
        self.db.executescript(MIGRATION)
        self.db.execute("INSERT INTO f_inv VALUES (1,'strong',1)")
        self.db.execute('DELETE FROM f_farms WHERE user=1')
        self.assertIsNone(self.power(1))
if __name__=='__main__': unittest.main(verbosity=2)
