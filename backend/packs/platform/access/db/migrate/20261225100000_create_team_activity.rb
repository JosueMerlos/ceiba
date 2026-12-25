# How many people of each business used the panel each day. TENANT tables.
#
#   team_activity_marks  who used it on a day, only until that day is closed. The id is random on purpose: the default
#                        uuidv7() would encode the moment of the person's first use.
#   team_activity_days   what stays: the count. `people_count` is null for the day recording started, which was partial.
#
# Rows of both are written once: the database rejects every UPDATE, so a closed count cannot change.
class CreateTeamActivity < ActiveRecord::Migration[8.1]
  def change
    create_tenant_table :team_activity_marks do |t|
      t.uuid :user_id, null: false
      t.date :day, null: false

      t.foreign_key :users, column: :user_id, name: "fk_team_activity_marks_user", on_delete: :cascade
      t.index %i[organization_id user_id day], unique: true, name: "uq_team_activity_marks_user_day"
    end
    change_column_default :team_activity_marks, :id, from: -> { "uuidv7()" }, to: -> { "gen_random_uuid()" }

    create_tenant_table :team_activity_days do |t|
      t.date :day, null: false
      t.integer :people_count

      t.index %i[organization_id day], unique: true, name: "uq_team_activity_days_day"
      t.check_constraint "people_count >= 0", name: "chk_team_activity_days_people_count"
    end

    # Dropping the tables takes the triggers with them.
    up_only do
      reject_updates :team_activity_marks
      reject_updates :team_activity_days
    end
  end
end
