module Access
  module Invitations
    # The role and place an invitation offers, validated against the current organization: a role of an organization
    # scope takes no company or branch, a company role takes a company and a branch role a branch of it.
    Destination = Data.define(:role, :company_id, :branch_id) do
      def self.resolve(role_key, company_id:, branch_id:)
        role = Role.find_by(key: role_key.to_s) or invalid!(:role_key, :inclusion)
        case role.scope_level
        when "organization" then new(role:, company_id: nil, branch_id: nil).tap { invalid!(:company_id, :present) if company_id || branch_id }
        when "company" then new(role:, company_id: existing_company(company_id), branch_id: nil).tap { invalid!(:branch_id, :present) if branch_id }
        else in_branch(role, company_id:, branch_id:)
        end
      end

      def self.in_branch(role, company_id:, branch_id:)
        branch_company_id = Tenancy::Directory.branch_company_id(branch_id) if branch_id
        invalid!(:branch_id, branch_id ? :invalid : :blank) unless branch_company_id
        invalid!(:company_id, :invalid) if company_id && company_id != branch_company_id

        new(role:, company_id: branch_company_id, branch_id:)
      end

      def self.existing_company(company_id)
        invalid!(:company_id, :blank) if company_id.blank?

        Tenancy::Directory.company!(company_id).id
      rescue ActiveRecord::RecordNotFound
        invalid!(:company_id, :invalid)
      end

      def self.invalid!(field, type)
        record = Invitation.new
        record.errors.add(field, type)
        raise ActiveRecord::RecordInvalid, record
      end
      private_class_method :in_branch, :existing_company

      def role_key = role.key
    end
  end
end
