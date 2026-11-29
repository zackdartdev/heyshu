// Picks the system bridge for the current OS. Both implementations export the same functions.
module.exports = process.platform === 'darwin' ? require('./darwin.cjs') : require('./win32.cjs');
