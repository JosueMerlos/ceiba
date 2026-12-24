module Identity
  # Names and emails of users for the operator's screens. Only id, name and email leave the pack.
  module UserDirectory
    Summary = Data.define(:id, :full_name, :email)

    module_function

    # { id => Summary }
    def summaries(ids)
      User.where(id: ids).pluck(:id, :full_name, :email).to_h { |id, full_name, email| [ id, Summary.new(id:, full_name:, email:) ] }
    end

    def id_by_email(email) = User.where(email: User.normalize_value_for(:email, email)).pick(:id)

    def ids_by_email_fragment(fragment)
      User.where("email ILIKE ?", "%#{User.sanitize_sql_like(fragment.strip.downcase)}%").ids
    end
  end
end
