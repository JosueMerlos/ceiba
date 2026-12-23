module Backoffice
  class BackupCode < ApplicationRecord
    self.table_name = "platform_backup_codes"

    belongs_to :staff
  end
end
