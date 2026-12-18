const test = require('node:test');
const assert = require('node:assert/strict');
const { validateDiscount, insertBooking, readDiscount, issueDeskToken } = require('./utils/discount');
const letter = 'data:application/pdf;base64,' + Buffer.from('%PDF-1.7').toString('base64');
const proof = 'data:image/png;base64,iVBORw0KGgo=';
function validate(documents) {
  const req = {body:{discount:{reason:'Letter', documents}}};
  const res = {status(s){this.code=s;return this;},json(){return this.code;}};
  validateDiscount(req, res, () => {});
  return res.code || req.discount;
}
test('discount requires supported files within limits', () => {
  for (const files of [[], [letter,proof,letter], [letter.replace('pdf','png')], [proof + 'x'.repeat(3000000)]]) {
    assert.equal(validate(files), 400);
  }
  assert.deepEqual(JSON.parse(validate([letter,proof]).documents), [letter,proof]);
});
test('request and booking commit or roll back together', async () => {
  const events = [];
  const db = {
    getConnection(){return this;},
    beginTransaction(){events.push('start');},
    commit(){events.push('commit');},
    rollback(){events.push('rollback');},
    release(){events.push('release');},
    query(sql, values) {
      if (sql === 'booking') return [{insertId:14}];
      assert.equal(values[0],14);
      if (values[1] === 'fail') throw Error('failed');
    }
  };
  await insertBooking(db, validate([letter]), 'booking', []);
  await assert.rejects(insertBooking(db, {reason:'fail'}, 'booking', []));
  assert.deepEqual(events,['start','commit','release','start','rollback','release']);
});
test('a role header alone cannot read proof', async () => {
  assert.equal(issueDeskToken({role:'user'}), undefined);
  let status;
  await readDiscount({get:()=> 'admin'}, {status(s){status=s;return this;},json(){}});
  assert.equal(status,401);
});
