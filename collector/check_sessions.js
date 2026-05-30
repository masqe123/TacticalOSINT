const { db, getSession } = require('./db');

db.serialize(async () => {
  db.all("SELECT key, length(value) as len FROM sessions", (err, rows) => {
    if (err) {
      console.error('Error reading sessions:', err);
    } else {
      console.log('Sessions in DB:', rows);
    }
    
    db.all("SELECT count(*) as count FROM tweets", (err, tweetRows) => {
      if (err) {
        console.error('Error reading tweets count:', err);
      } else {
        console.log('Total tweets in DB:', tweetRows);
      }
      db.close();
    });
  });
});
