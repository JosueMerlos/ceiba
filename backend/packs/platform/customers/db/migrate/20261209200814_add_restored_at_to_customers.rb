class AddRestoredAtToCustomers < ActiveRecord::Migration[8.1]
  def change
    add_column :customers, :restored_at, :datetime
  end
end
