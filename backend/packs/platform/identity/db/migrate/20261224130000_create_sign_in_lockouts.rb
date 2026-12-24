# Wrong passwords per address, whether or not it has an account. Only a pseudonym of the address is kept.
class CreateSignInLockouts < ActiveRecord::Migration[8.1]
  def change
    create_table :sign_in_lockouts, id: false do |t|
      t.string :email_digest, null: false, primary_key: true
      t.integer :failures, null: false, default: 0
      t.datetime :locked_until
      t.datetime :last_failure_at
      # While it runs, the address cannot be locked: set by a password reset.
      t.datetime :grace_until
      t.timestamps
    end
  end
end
