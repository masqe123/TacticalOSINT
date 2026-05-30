const { db } = require('./db');

db.serialize(() => {
  db.run("DELETE FROM sessions", function(err) {
    if (err) {
      console.error('Error clearing sessions:', err);
    } else {
      console.log('Successfully cleared all saved sessions and cookies in SQLite database.');
    }
    db.close();
  });
});
