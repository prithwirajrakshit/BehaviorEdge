import os
import sys
from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker

# Add the current directory to path
sys.path.append(os.path.dirname(os.path.abspath(__file__)))

from database import Base
from models import (
    User,
    ProcessedEvent,
    Profile,
    Rule,
    Trade,
    ChatMessage,
    JournalDailyNote,
    JournalWeeklyGoal,
    JournalAccountBalance,
    JournalMarketEvent,
    JournalTrade,
    JournalRuleCheck
)

# Read environment variables
RAILWAY_DATABASE_URL = os.getenv("RAILWAY_DATABASE_URL")
SUPABASE_DATABASE_URL = os.getenv("SUPABASE_DATABASE_URL")

if not RAILWAY_DATABASE_URL or not SUPABASE_DATABASE_URL:
    print("ERROR: Both RAILWAY_DATABASE_URL and SUPABASE_DATABASE_URL environment variables must be set.")
    print("Example usage (PowerShell):")
    print("  $env:RAILWAY_DATABASE_URL='postgresql://...'")
    print("  $env:SUPABASE_DATABASE_URL='postgresql://...'")
    print("  python backend/migrate_db.py")
    sys.exit(1)

print("Connecting to engines...")
source_engine = create_engine(RAILWAY_DATABASE_URL)
dest_engine = create_engine(SUPABASE_DATABASE_URL)

# 1. Create tables on destination Supabase DB if they don't exist
print("Ensuring target database schemas are synchronized...")
Base.metadata.create_all(bind=dest_engine)

# 2. Run programmatic schema migrations
print("Running target database startup alter migrations...")
alter_migrations = [
    "ALTER TABLE users ADD COLUMN IF NOT EXISTS full_name VARCHAR;",
    "ALTER TABLE users ADD COLUMN IF NOT EXISTS bio TEXT;",
    "ALTER TABLE users ADD COLUMN IF NOT EXISTS avatar_url VARCHAR;",
    "ALTER TABLE users ADD COLUMN IF NOT EXISTS location VARCHAR;",
    "ALTER TABLE users ADD COLUMN IF NOT EXISTS website VARCHAR;",
    "ALTER TABLE users ADD COLUMN IF NOT EXISTS twitter VARCHAR;",
    "ALTER TABLE users ADD COLUMN IF NOT EXISTS experience_level VARCHAR DEFAULT 'Intermediate';",
    "ALTER TABLE users ADD COLUMN IF NOT EXISTS otp_code VARCHAR(6);",
    "ALTER TABLE users ADD COLUMN IF NOT EXISTS otp_expires_at TIMESTAMP;",
    "ALTER TABLE users ADD COLUMN IF NOT EXISTS subscription_tier VARCHAR DEFAULT 'free';",
    "ALTER TABLE users ADD COLUMN IF NOT EXISTS supabase_id VARCHAR UNIQUE;",
    "ALTER TABLE rules ADD COLUMN IF NOT EXISTS category VARCHAR DEFAULT 'General';",
    "ALTER TABLE rules ADD COLUMN IF NOT EXISTS is_active BOOLEAN DEFAULT TRUE;",
    "ALTER TABLE rules ADD COLUMN IF NOT EXISTS times_checked INTEGER DEFAULT 0;",
    "ALTER TABLE rules ADD COLUMN IF NOT EXISTS times_broken INTEGER DEFAULT 0;",
    "ALTER TABLE rules ADD COLUMN IF NOT EXISTS created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP;",
    "ALTER TABLE journal_trades ADD COLUMN IF NOT EXISTS emotion_before VARCHAR DEFAULT 'Neutral';",
    "ALTER TABLE journal_trades ADD COLUMN IF NOT EXISTS emotion_after VARCHAR DEFAULT 'Neutral';"
]
with dest_engine.connect() as conn:
    for sql in alter_migrations:
        try:
            from sqlalchemy import text
            conn.execute(text(sql))
            conn.commit()
        except Exception as e:
            print(f"Schema alter info/warning: {e}")

# 3. Open sessions
SessionSrc = sessionmaker(bind=source_engine)
SessionDest = sessionmaker(bind=dest_engine)

session_src = SessionSrc()
session_dest = SessionDest()

def migrate_table(model):
    table_name = model.__tablename__
    print(f"\nMigrating table '{table_name}'...")
    
    # Check if target already has data
    existing_count = session_dest.query(model).count()
    if existing_count > 0:
        print(f"Warning: Table '{table_name}' already contains {existing_count} records in target. Skipping to prevent duplicate keys.")
        return
        
    records = session_src.query(model).all()
    print(f"Found {len(records)} records in source.")
    
    if not records:
        print(f"No records to migrate for '{table_name}'.")
        return
        
    count = 0
    for rec in records:
        # Clone attributes
        state = rec.__dict__.copy()
        state.pop('_sa_instance_state', None)
        
        cloned = model(**state)
        session_dest.add(cloned)
        count += 1
        
    session_dest.commit()
    print(f"Successfully migrated {count} rows for '{table_name}'.")

try:
    # Ordered by foreign key dependency
    models_to_migrate = [
        User,
        ProcessedEvent,
        Profile,
        Rule,
        Trade,
        ChatMessage,
        JournalDailyNote,
        JournalWeeklyGoal,
        JournalAccountBalance,
        JournalMarketEvent,
        JournalTrade,
        JournalRuleCheck
    ]
    
    for model in models_to_migrate:
        migrate_table(model)
        
    # Reset all auto-increment sequences to sync after direct inserts
    print("\nResetting database auto-increment sequences...")
    tables_to_reset = [
        "users",
        "rules",
        "trades",
        "profiles",
        "journal_trades",
        "journal_daily_notes",
        "journal_weekly_goals",
        "journal_account_balances",
        "journal_market_events",
        "journal_rule_checks",
        "chat_messages"
    ]
    for table in tables_to_reset:
        try:
            sql = f"SELECT setval(pg_get_serial_sequence('{table}', 'id'), coalesce(max(id), 1)) FROM {table};"
            from sqlalchemy import text
            session_dest.execute(text(sql))
            session_dest.commit()
            print(f"  Successfully reset sequence for '{table}'")
        except Exception as e:
            print(f"  Warning: could not reset sequence for '{table}': {e}")
            
    print("\nDATABASE MIGRATION COMPLETED SUCCESSFULLY!")
    
except Exception as e:
    session_dest.rollback()
    print(f"\nMigration failed with error: {e}")
    sys.exit(1)
finally:
    session_src.close()
    session_dest.close()
