// create-users.js
const { createClient } = require('@supabase/supabase-js');
const fs = require('fs');
require('dotenv').config({ path: '.env.local' });

// 1. Connect to Supabase using your secret admin key
const supabaseAdmin = createClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL,
  process.env.SUPABASE_SERVICE_ROLE_KEY
);

async function createUsers() {
  try {
    // 2. Read the CSV file
    const csvData = fs.readFileSync('users.csv', 'utf-8');
    const lines = csvData.split('\n');

    let successCount = 0;
    let errorCount = 0;

    // 3. Loop through each line in the CSV
    for (let i = 0; i < lines.length; i++) {
      const line = lines[i].trim();
      if (!line) continue; // Skip empty lines

      // Split by comma. Assuming format: username,password
      const [username, password] = line.split(',');

      // Skip the header row if it says "username"
      if (username.trim().toLowerCase() === 'username') continue;

      const cleanUsername = username.trim().toLowerCase();
      const cleanPassword = password.trim();
      
      if (!cleanUsername || !cleanPassword) continue;

      // 4. Create the dummy email
      const dummyEmail = `${cleanUsername}@rispayroll.local`;

      // 5. Create the user in Supabase Auth
      const { data, error } = await supabaseAdmin.auth.admin.createUser({
        email: dummyEmail,
        password: cleanPassword,
        email_confirm: true, // Auto-confirm so they can log in immediately
      });

      if (error) {
        console.error(`❌ Failed for ${cleanUsername}:`, error.message);
        errorCount++;
      } else {
        console.log(`✅ Created: ${dummyEmail}`);
        successCount++;
      }
    }

    console.log(`\n🎉 Done! Created ${successCount} users. Failed: ${errorCount}`);
    
  } catch (error) {
    console.error("Error reading CSV or running script:", error);
  }
}

createUsers();