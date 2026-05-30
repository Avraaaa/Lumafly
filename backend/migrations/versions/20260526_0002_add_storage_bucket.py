"""add_storage_bucket

Revision ID: 20260526_0002
Revises: 20260526_0001
Create Date: 2026-05-26 21:00:00.000000

"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


# revision identifiers, used by Alembic.
revision: str = '20260526_0002'
down_revision: Union[str, None] = '20260526_0001'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    # 1. Insert bucket
    op.execute("""
        INSERT INTO storage.buckets (id, name, public) 
        VALUES ('product-images', 'product-images', true) 
        ON CONFLICT (id) DO NOTHING;
    """)

    # 2. Add RLS Policies for storage.objects
    # Public read access
    op.execute("""
        CREATE POLICY "Product Images Public Access" ON storage.objects 
        FOR SELECT 
        USING ( bucket_id = 'product-images' );
    """)

    # Authenticated upload access: user must be owner/staff of the shop matching the first folder in the path
    op.execute("""
        CREATE POLICY "Product Images Auth Upload" ON storage.objects 
        FOR INSERT 
        TO authenticated 
        WITH CHECK ( 
            bucket_id = 'product-images' 
            AND (
                auth.uid() IN (
                    SELECT auth_user_id 
                    FROM public.users 
                    WHERE role IN ('owner', 'staff') 
                    AND is_active = true 
                    AND shop_id::text = (string_to_array(name, '/'))[1]
                )
            )
        );
    """)

    # Authenticated update access
    op.execute("""
        CREATE POLICY "Product Images Auth Update" ON storage.objects 
        FOR UPDATE 
        TO authenticated 
        USING ( 
            bucket_id = 'product-images' 
            AND (
                auth.uid() IN (
                    SELECT auth_user_id 
                    FROM public.users 
                    WHERE role IN ('owner', 'staff') 
                    AND is_active = true 
                    AND shop_id::text = (string_to_array(name, '/'))[1]
                )
            )
        );
    """)

    # Authenticated delete access
    op.execute("""
        CREATE POLICY "Product Images Auth Delete" ON storage.objects 
        FOR DELETE 
        TO authenticated 
        USING ( 
            bucket_id = 'product-images' 
            AND (
                auth.uid() IN (
                    SELECT auth_user_id 
                    FROM public.users 
                    WHERE role IN ('owner', 'staff') 
                    AND is_active = true 
                    AND shop_id::text = (string_to_array(name, '/'))[1]
                )
            )
        );
    """)


def downgrade() -> None:
    op.execute('DROP POLICY IF EXISTS "Product Images Auth Delete" ON storage.objects;')
    op.execute('DROP POLICY IF EXISTS "Product Images Auth Update" ON storage.objects;')
    op.execute('DROP POLICY IF EXISTS "Product Images Auth Upload" ON storage.objects;')
    op.execute('DROP POLICY IF EXISTS "Product Images Public Access" ON storage.objects;')
    op.execute("DELETE FROM storage.buckets WHERE id = 'product-images';")
