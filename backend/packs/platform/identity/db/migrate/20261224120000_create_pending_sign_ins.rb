# The step between a right password and a session: it grants nothing but finishing (or leaving) the second factor.
# Global, like `sessions`.
class CreatePendingSignIns < ActiveRecord::Migration[8.1]
  def change
    create_table :pending_sign_ins, id: :uuid do |t|
      t.uuid :user_id, null: false
      t.string :token_digest, null: false
      t.inet :ip
      t.string :user_agent
      t.datetime :expires_at, null: false
      # Set once, when it is used or left.
      t.datetime :consumed_at
      t.timestamps
      t.foreign_key :users, column: :user_id, name: "fk_pending_sign_ins_user"
      t.index :token_digest, unique: true
      t.index :user_id
    end
  end
end
