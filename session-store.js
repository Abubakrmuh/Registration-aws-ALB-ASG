// Keeps sessions in a DynamoDB table, so every server behind the load balancer
// can read them. Items expire by themselves through the table's TTL ("expires").
const { Store } = require('express-session');
const { DynamoDBClient } = require('@aws-sdk/client-dynamodb');
const { DynamoDBDocumentClient, GetCommand, PutCommand, DeleteCommand } = require('@aws-sdk/lib-dynamodb');

class DynamoStore extends Store {
  constructor(table, clientOptions = {}) {
    super();
    this.table = table;
    this.db = DynamoDBDocumentClient.from(new DynamoDBClient(clientOptions));
  }

  get(sid, done) {
    this.db.send(new GetCommand({ TableName: this.table, Key: { sid }, ConsistentRead: true })).then(({ Item }) => {
      // DynamoDB can take a while to remove an expired item, so check the time too.
      if (!Item || Item.expires <= Date.now() / 1000) return done(null, null);
      done(null, JSON.parse(Item.data));
    }).catch(done);
  }

  set(sid, sess, done = () => {}) {
    const maxAge = sess.cookie.originalMaxAge || 1000 * 60 * 30;
    const Item = { sid, data: JSON.stringify(sess), expires: Math.floor((Date.now() + maxAge) / 1000) };
    this.db.send(new PutCommand({ TableName: this.table, Item })).then(() => done(null), done);
  }

  touch(sid, sess, done) { this.set(sid, sess, done); }

  destroy(sid, done = () => {}) {
    this.db.send(new DeleteCommand({ TableName: this.table, Key: { sid } })).then(() => done(null), done);
  }
}

module.exports = DynamoStore;
